import { query, withTransaction } from '../db';
import { recordAuditInTx } from '../audit';
import { verifyAuthorizedNetwork } from '../network/ip-verifier';
import {
  consumeVerifiedBiometricSessionInTx,
  getBiometricPolicy,
  hasActiveBiometricException,
} from '../biometrics/service';
import {
  evaluateAttendanceWindow,
  getEffectiveScheduleForClass,
  getZonedNow,
  parseTimeToMinutes,
} from './schedule';

export interface MarkAttendanceResult {
  httpStatus: number;
  body: {
    ok: boolean;
    code: string;
    message: string;
    record?: {
      id: string;
      attendanceDate: string;
      status: string;
      markedAt: string;
      verificationMethod: string;
      biometricMethod?: string;
      biometricProvider?: string | null;
    };
  };
}

export async function markStudentAttendance(params: {
  userId: string;
  clientIp: string;
  gatewayToken?: string | null;
  idempotencyKey?: string | null;
  biometricTransactionId?: string | null;
  faceTransactionId?: string | null;
  fingerprintTransactionId?: string | null;
  now?: Date;
}): Promise<MarkAttendanceResult> {
  const now = params.now ?? new Date();
  const networkCheck = await verifyAuthorizedNetwork({
    clientIp: params.clientIp,
    gatewayToken: params.gatewayToken,
  });

  return withTransaction(async (client) => {
    const studentRes = await client.query<{
      id: string;
      class_id: string;
      section_id: string;
      admission_number: string;
    }>(
      'SELECT id, class_id, section_id, admission_number FROM students WHERE user_id = $1 FOR UPDATE',
      [params.userId]
    );
    const student = studentRes.rows[0];
    if (!student) {
      return {
        httpStatus: 404,
        body: { ok: false, code: 'STUDENT_NOT_FOUND', message: 'Student profile not found.' },
      };
    }

    const schedule = await getEffectiveScheduleForClass(student.class_id, client);
    const zonedNow = getZonedNow(schedule.timezone, now);

    // 1. Check idempotency key first so safe retries return the exact prior outcome
    if (params.idempotencyKey) {
      const idemRes = await client.query<{
        response_status: number;
        response_body: MarkAttendanceResult['body'];
      }>(
        'SELECT response_status, response_body FROM attendance_idempotency_keys WHERE key = $1 AND user_id = $2',
        [params.idempotencyKey, params.userId]
      );
      if (idemRes.rows[0]) {
        return {
          httpStatus: idemRes.rows[0].response_status,
          body: idemRes.rows[0].response_body,
        };
      }
    }

    // 2. Enforce server-side network verification
    if (!networkCheck.authorized) {
      await recordAuditInTx(client, {
        actorUserId: params.userId,
        actorRole: 'STUDENT',
        action: 'ATTENDANCE_NETWORK_REJECTED',
        targetType: 'student',
        targetId: student.id,
        status: 'BLOCKED',
        ipAddress: networkCheck.clientIp,
        metadata: {
          reason: networkCheck.reason,
          attendanceDate: zonedNow.dateStr,
        },
      });
      return {
        httpStatus: 403,
        body: {
          ok: false,
          code: 'UNAUTHORIZED_NETWORK',
          message: networkCheck.reason,
        },
      };
    }

    // 3. Replay guard for gateway attestation JTI if present
    if (params.gatewayToken && networkCheck.trustLevel === 'GATEWAY_ATTESTED') {
      const jti = JSON.parse(
        Buffer.from(params.gatewayToken.split('.')[0] ?? '', 'base64url').toString('utf8')
      ).jti as string;
      const replayCheck = await client.query<{ id: string }>(
        'SELECT id FROM attendance_records WHERE gateway_attestation_jti = $1 LIMIT 1',
        [jti]
      );
      if (replayCheck.rows[0]) {
        await recordAuditInTx(client, {
          actorUserId: params.userId,
          actorRole: 'STUDENT',
          action: 'ATTENDANCE_REPLAY_ATTEMPT',
          targetType: 'student',
          targetId: student.id,
          status: 'BLOCKED',
          ipAddress: networkCheck.clientIp,
          metadata: { jti },
        });
        return {
          httpStatus: 409,
          body: {
            ok: false,
            code: 'REPLAY_DETECTED',
            message: 'Gateway attestation token has already been used.',
          },
        };
      }
    }

    // 4. Holiday & working-day & attendance window check
    const holidayRes = await client.query<{ title: string }>(
      'SELECT title FROM school_holidays WHERE holiday_date = $1',
      [zonedNow.dateStr]
    );
    const isHoliday = Boolean(holidayRes.rows[0]);
    const windowEval = evaluateAttendanceWindow({ zonedNow, schedule, isHoliday });

    if (windowEval.state !== 'OPEN_ON_TIME' && windowEval.state !== 'OPEN_LATE') {
      await recordAuditInTx(client, {
        actorUserId: params.userId,
        actorRole: 'STUDENT',
        action: 'ATTENDANCE_OUTSIDE_WINDOW',
        targetType: 'student',
        targetId: student.id,
        status: 'BLOCKED',
        ipAddress: networkCheck.clientIp,
        metadata: {
          windowState: windowEval.state,
          localTime: zonedNow.timeStr,
          attendanceDate: zonedNow.dateStr,
        },
      });
      return {
        httpStatus: 422,
        body: {
          ok: false,
          code: windowEval.state,
          message: windowEval.message,
        },
      };
    }

    // 5. Prevent duplicate daily attendance
    const existingRes = await client.query<{
      id: string;
      status: string;
      marked_at: string | Date | null;
      verification_method: string | null;
    }>(
      'SELECT id, status, marked_at, verification_method FROM attendance_records WHERE student_id = $1 AND attendance_date = $2',
      [student.id, zonedNow.dateStr]
    );

    if (existingRes.rows[0]) {
      const existing = existingRes.rows[0];
      const markedIso =
        existing.marked_at instanceof Date
          ? existing.marked_at.toISOString()
          : existing.marked_at
            ? new Date(existing.marked_at).toISOString()
            : now.toISOString();
      const body: MarkAttendanceResult['body'] = {
        ok: false,
        code: 'ALREADY_MARKED',
        message: `Attendance already recorded for today (${existing.status}).`,
        record: {
          id: existing.id,
          attendanceDate: zonedNow.dateStr,
          status: existing.status,
          markedAt: markedIso,
          verificationMethod: existing.verification_method ?? 'UNKNOWN',
        },
      };
      if (params.idempotencyKey) {
        await client.query(
          `INSERT INTO attendance_idempotency_keys (key, user_id, attendance_date, response_status, response_body)
           VALUES ($1, $2, $3, $4, $5::jsonb)
           ON CONFLICT (key) DO NOTHING`,
          [params.idempotencyKey, params.userId, zonedNow.dateStr, 409, JSON.stringify(body)]
        );
      }
      return { httpStatus: 409, body };
    }

    // 5b. Admin-controlled Biometric Policy Enforcement (Cases A, B, C, D)
    //     Case A: Face enabled, Fingerprint disabled -> FACE verification required
    //     Case B: Face disabled, Fingerprint enabled -> FINGERPRINT verification required
    //     Case C: Both enabled -> BOTH FACE AND FINGERPRINT verification required
    //     Case D: Both disabled -> Existing attendance rules (unless requireBiometricForAttendance set)
    const bioPolicy = await getBiometricPolicy(client);
    const faceRequired = bioPolicy.faceVerificationEnabled;
    const fpRequired = bioPolicy.fingerprintVerificationEnabled;
    const anyMethodRequired = faceRequired || fpRequired || bioPolicy.requireBiometricForAttendance;

    let biometricMethod: string = 'NOT_REQUIRED';
    let biometricProvider: string | null = null;
    let biometricTransactionId: string | null = params.biometricTransactionId ?? null;
    let faceTransactionId: string | null = null;
    let fingerprintTransactionId: string | null = null;

    if (anyMethodRequired) {
      const exception = bioPolicy.allowAlternativeVerification
        ? await hasActiveBiometricException(student.id, client)
        : { approved: false };

      if (exception.approved) {
        biometricMethod = 'ALTERNATIVE_EXCEPTION_APPROVED';
      } else if (faceRequired && fpRequired) {
        // Case C: BOTH required
        const fTx = params.faceTransactionId ?? null;
        const pTx = params.fingerprintTransactionId ?? null;
        if (!fTx || !pTx) {
          await recordAuditInTx(client, {
            actorUserId: params.userId,
            actorRole: 'STUDENT',
            action: 'BIOMETRIC_BOTH_REQUIRED_MISSING',
            targetType: 'student',
            targetId: student.id,
            status: 'BLOCKED',
            ipAddress: networkCheck.clientIp,
            metadata: { hasFace: Boolean(fTx), hasFingerprint: Boolean(pTx) },
          });
          return {
            httpStatus: 403,
            body: {
              ok: false,
              code: 'BIOMETRIC_BOTH_REQUIRED',
              message:
                'Both face and fingerprint verification are required by school policy before attendance can be accepted.',
            },
          };
        }
        const fCheck = await consumeVerifiedBiometricSessionInTx(client, {
          studentId: student.id,
          userId: params.userId,
          transactionId: fTx,
          expectedMethod: 'FACE',
          clientIp: networkCheck.clientIp,
          now,
        });
        if (!fCheck.ok) {
          return {
            httpStatus: 403,
            body: {
              ok: false,
              code: fCheck.code ?? 'FACE_VERIFICATION_FAILED',
              message: fCheck.message ?? 'Face verification failed.',
            },
          };
        }
        const pCheck = await consumeVerifiedBiometricSessionInTx(client, {
          studentId: student.id,
          userId: params.userId,
          transactionId: pTx,
          expectedMethod: 'FINGERPRINT',
          clientIp: networkCheck.clientIp,
          now,
        });
        if (!pCheck.ok) {
          return {
            httpStatus: 403,
            body: {
              ok: false,
              code: pCheck.code ?? 'FINGERPRINT_VERIFICATION_FAILED',
              message: pCheck.message ?? 'Fingerprint verification failed.',
            },
          };
        }
        faceTransactionId = fTx;
        fingerprintTransactionId = pTx;
        biometricTransactionId = fTx;
        biometricMethod = 'PROVIDER_FACE_AND_FINGERPRINT';
        biometricProvider = [fCheck.providerId, pCheck.providerId].filter(Boolean).join(',');
      } else {
        // Case A (FACE only), Case B (FINGERPRINT only), or legacy single-required
        const expectedMethod = faceRequired ? 'FACE' : fpRequired ? 'FINGERPRINT' : undefined;
        const candidateTx =
          expectedMethod === 'FACE'
            ? (params.faceTransactionId ?? params.biometricTransactionId ?? null)
            : expectedMethod === 'FINGERPRINT'
              ? (params.fingerprintTransactionId ?? params.biometricTransactionId ?? null)
              : (params.biometricTransactionId ??
                params.faceTransactionId ??
                params.fingerprintTransactionId ??
                null);

        if (!candidateTx) {
          await recordAuditInTx(client, {
            actorUserId: params.userId,
            actorRole: 'STUDENT',
            action: 'BIOMETRIC_REQUIRED_MISSING',
            targetType: 'student',
            targetId: student.id,
            status: 'BLOCKED',
            ipAddress: networkCheck.clientIp,
            metadata: { expectedMethod: expectedMethod ?? 'ANY' },
          });
          return {
            httpStatus: 403,
            body: {
              ok: false,
              code: 'BIOMETRIC_VERIFICATION_REQUIRED',
              message: expectedMethod
                ? `${expectedMethod === 'FACE' ? 'Face' : 'Fingerprint'} verification (or an approved audited exception) is required before attendance can be accepted.`
                : 'Approved biometric identity verification (or an active non-biometric exception) is required before attendance can be accepted.',
            },
          };
        }

        const bioCheck = await consumeVerifiedBiometricSessionInTx(client, {
          studentId: student.id,
          userId: params.userId,
          transactionId: candidateTx,
          expectedMethod,
          clientIp: networkCheck.clientIp,
          now,
        });
        if (!bioCheck.ok) {
          return {
            httpStatus: 403,
            body: {
              ok: false,
              code: bioCheck.code ?? 'BIOMETRIC_VERIFICATION_FAILED',
              message: bioCheck.message ?? 'Biometric identity verification failed.',
            },
          };
        }
        biometricMethod = bioCheck.method ?? 'PROVIDER_VERIFIED';
        biometricProvider = bioCheck.providerId ?? null;
        biometricTransactionId = candidateTx;
        if (bioCheck.biometricMethod === 'FACE') faceTransactionId = candidateTx;
        if (bioCheck.biometricMethod === 'FINGERPRINT') fingerprintTransactionId = candidateTx;
      }
    } else if (params.biometricTransactionId) {
      // Optional verification supplied even when Case D (both disabled)
      const bioCheck = await consumeVerifiedBiometricSessionInTx(client, {
        studentId: student.id,
        userId: params.userId,
        transactionId: params.biometricTransactionId,
        clientIp: networkCheck.clientIp,
        now,
      });
      if (!bioCheck.ok) {
        return {
          httpStatus: 403,
          body: {
            ok: false,
            code: bioCheck.code ?? 'BIOMETRIC_VERIFICATION_FAILED',
            message: bioCheck.message ?? 'Biometric identity verification failed.',
          },
        };
      }
      biometricMethod = bioCheck.method ?? 'PROVIDER_VERIFIED';
      biometricProvider = bioCheck.providerId ?? null;
      biometricTransactionId = params.biometricTransactionId;
      if (bioCheck.biometricMethod === 'FACE') faceTransactionId = params.biometricTransactionId;
      if (bioCheck.biometricMethod === 'FINGERPRINT') {
        fingerprintTransactionId = params.biometricTransactionId;
      }
    }

    // 6. Insert authoritative server-timestamped attendance record
    const targetStatus = windowEval.state === 'OPEN_LATE' ? 'LATE' : 'PRESENT';
    const gatewayJti =
      params.gatewayToken && networkCheck.trustLevel === 'GATEWAY_ATTESTED'
        ? (JSON.parse(
            Buffer.from(params.gatewayToken.split('.')[0] ?? '', 'base64url').toString('utf8')
          ).jti as string)
        : null;

    const insertRes = await client.query<{
      id: string;
      status: string;
      marked_at: string | Date;
    }>(
      `INSERT INTO attendance_records
        (student_id, attendance_date, status, marked_at, source, client_ip, network_id, verification_method, gateway_attestation_jti, idempotency_key, biometric_method, biometric_provider, biometric_transaction_id, face_transaction_id, fingerprint_transaction_id)
       VALUES ($1, $2, $3, $4, 'STUDENT_SELF', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (student_id, attendance_date) DO NOTHING
       RETURNING id, status, marked_at`,
      [
        student.id,
        zonedNow.dateStr,
        targetStatus,
        now.toISOString(),
        networkCheck.clientIp,
        networkCheck.matchedNetworkId,
        networkCheck.verificationMethod,
        gatewayJti,
        params.idempotencyKey ?? null,
        biometricMethod,
        biometricProvider,
        biometricTransactionId,
        faceTransactionId,
        fingerprintTransactionId,
      ]
    );

    const inserted = insertRes.rows[0];
    if (!inserted) {
      return {
        httpStatus: 409,
        body: {
          ok: false,
          code: 'ALREADY_MARKED',
          message: 'Attendance was already recorded for today.',
        },
      };
    }

    const markedAtIso =
      inserted.marked_at instanceof Date
        ? inserted.marked_at.toISOString()
        : new Date(inserted.marked_at).toISOString();

    const successBody: MarkAttendanceResult['body'] = {
      ok: true,
      code: 'ATTENDANCE_RECORDED',
      message:
        targetStatus === 'LATE'
          ? 'Attendance marked as Late on authorized school Wi-Fi.'
          : 'Attendance marked Present on authorized school Wi-Fi.',
      record: {
        id: inserted.id,
        attendanceDate: zonedNow.dateStr,
        status: inserted.status,
        markedAt: markedAtIso,
        verificationMethod: networkCheck.verificationMethod,
        biometricMethod,
        biometricProvider,
      },
    };

    if (params.idempotencyKey) {
      await client.query(
        `INSERT INTO attendance_idempotency_keys (key, user_id, attendance_date, response_status, response_body)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (key) DO NOTHING`,
        [params.idempotencyKey, params.userId, zonedNow.dateStr, 201, JSON.stringify(successBody)]
      );
    }

    await recordAuditInTx(client, {
      actorUserId: params.userId,
      actorRole: 'STUDENT',
      action: 'ATTENDANCE_MARKED',
      targetType: 'attendance_record',
      targetId: inserted.id,
      status: 'SUCCESS',
      ipAddress: networkCheck.clientIp,
      metadata: {
        studentId: student.id,
        admissionNumber: student.admission_number,
        attendanceDate: zonedNow.dateStr,
        recordedStatus: inserted.status,
        networkLabel: networkCheck.matchedNetworkLabel,
        verificationMethod: networkCheck.verificationMethod,
        biometricMethod,
        biometricProvider,
      },
    });

    return { httpStatus: 201, body: successBody };
  });
}

export interface AutoProcessResult {
  dateStr: string;
  skippedReason?: string;
  leavesMarked: number;
  absentsMarked: number;
  holidaysMarked: number;
}

/**
 * Idempotent scheduled background job:
 * Marks approved leave as LEAVE and closes-out unverified students as ABSENT
 * once their class attendance close_time has passed.
 */
export async function processAutomaticAttendance(params?: {
  targetDate?: string;
  now?: Date;
  forceAfterClose?: boolean;
  actorUserId?: string | null;
}): Promise<AutoProcessResult> {
  const now = params?.now ?? new Date();

  const globalSchedule = await getEffectiveScheduleForClass(null);
  const zonedNow = getZonedNow(globalSchedule.timezone, now);
  const dateStr = params?.targetDate ?? zonedNow.dateStr;

  const jobRunRes = await query<{ id: string }>(
    `INSERT INTO job_runs (job_name, run_date, status) VALUES ('AUTO_ATTENDANCE_CLOSEOUT', $1, 'RUNNING') RETURNING id`,
    [dateStr]
  );
  const jobRunId = jobRunRes.rows[0]?.id;

  try {
    if (!globalSchedule.autoMarkAbsentEnabled && !params?.forceAfterClose) {
      if (jobRunId) {
        await query(
          `UPDATE job_runs SET status = 'COMPLETED', records_processed = 0, finished_at = NOW() WHERE id = $1`,
          [jobRunId]
        );
      }
      return {
        dateStr,
        skippedReason: 'Automatic absent processing is disabled in school settings.',
        leavesMarked: 0,
        absentsMarked: 0,
        holidaysMarked: 0,
      };
    }

    const result = await withTransaction(async (client) => {
      // Check weekday for targetDate
      const targetDateObj = new Date(`${dateStr}T12:00:00Z`);
      const targetZoned = getZonedNow(globalSchedule.timezone, targetDateObj);
      if (!globalSchedule.workingDays.includes(targetZoned.isoWeekday)) {
        return {
          dateStr,
          skippedReason: 'Non-working school day',
          leavesMarked: 0,
          absentsMarked: 0,
          holidaysMarked: 0,
        };
      }

      // Check holiday
      const holidayRes = await client.query<{ id: string; title: string }>(
        'SELECT id, title FROM school_holidays WHERE holiday_date = $1',
        [dateStr]
      );
      if (holidayRes.rows[0]) {
        const holInsert = await client.query<{ id: string }>(
          `INSERT INTO attendance_records (student_id, attendance_date, status, source)
           SELECT s.id, $1::date, 'HOLIDAY', 'AUTO_ABSENT_JOB'
           FROM students s
           JOIN users u ON u.id = s.user_id
           WHERE u.is_active = TRUE
           ON CONFLICT (student_id, attendance_date) DO NOTHING
           RETURNING id`,
          [dateStr]
        );
        return {
          dateStr,
          skippedReason: `Holiday: ${holidayRes.rows[0].title}`,
          leavesMarked: 0,
          absentsMarked: 0,
          holidaysMarked: holInsert.rows.length,
        };
      }

      // 1. Mark approved leaves first (idempotent)
      const leaveRes = await client.query<{ id: string }>(
        `INSERT INTO attendance_records (student_id, attendance_date, status, source, marked_at)
         SELECT DISTINCT s.id, $1::date, 'LEAVE', 'LEAVE_AUTO', NOW()
         FROM students s
         JOIN users u ON u.id = s.user_id
         JOIN leave_requests lr ON lr.student_id = s.id
         WHERE u.is_active = TRUE
           AND lr.status = 'APPROVED'
           AND $1::date BETWEEN lr.start_date AND lr.end_date
         ON CONFLICT (student_id, attendance_date) DO NOTHING
         RETURNING id`,
        [dateStr]
      );

      // 2. Find classes whose close time has passed (or all if past date / forced)
      const classesRes = await client.query<{ id: string }>('SELECT id FROM classes');
      const eligibleClassIds: string[] = [];
      const isPastDate = dateStr < zonedNow.dateStr;

      for (const cls of classesRes.rows) {
        const sched = await getEffectiveScheduleForClass(cls.id, client);
        const closeMin = parseTimeToMinutes(sched.closeTime);
        if (params?.forceAfterClose || isPastDate || zonedNow.minutesSinceMidnight > closeMin) {
          eligibleClassIds.push(cls.id);
        }
      }

      let absentsMarked = 0;
      if (eligibleClassIds.length > 0) {
        const absRes = await client.query<{ id: string }>(
          `INSERT INTO attendance_records (student_id, attendance_date, status, source, marked_at)
           SELECT s.id, $1::date, 'ABSENT', 'AUTO_ABSENT_JOB', NOW()
           FROM students s
           JOIN users u ON u.id = s.user_id
           WHERE u.is_active = TRUE
             AND s.class_id = ANY($2::uuid[])
           ON CONFLICT (student_id, attendance_date) DO NOTHING
           RETURNING id`,
          [dateStr, eligibleClassIds]
        );
        absentsMarked = absRes.rows.length;
      }

      await recordAuditInTx(client, {
        actorUserId: params?.actorUserId ?? null,
        actorRole: params?.actorUserId ? 'ADMIN' : 'SYSTEM_JOB',
        action: 'AUTO_ATTENDANCE_PROCESSED',
        targetType: 'attendance_date',
        targetId: dateStr,
        status: 'SUCCESS',
        metadata: {
          leavesMarked: leaveRes.rows.length,
          absentsMarked,
          eligibleClassesCount: eligibleClassIds.length,
        },
      });

      return {
        dateStr,
        leavesMarked: leaveRes.rows.length,
        absentsMarked,
        holidaysMarked: 0,
      };
    });

    if (jobRunId) {
      await query(
        `UPDATE job_runs SET status = 'COMPLETED', records_processed = $1, finished_at = NOW() WHERE id = $2`,
        [result.leavesMarked + result.absentsMarked + result.holidaysMarked, jobRunId]
      );
    }

    return result;
  } catch (err) {
    if (jobRunId) {
      await query(
        `UPDATE job_runs SET status = 'FAILED', error_message = $1, finished_at = NOW() WHERE id = $2`,
        [err instanceof Error ? err.message : String(err), jobRunId]
      ).catch(() => undefined);
    }
    throw err;
  }
}
