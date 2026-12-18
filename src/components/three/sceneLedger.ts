export type MoodId = 'dawn' | 'morning' | 'noon' | 'atrium' | 'twilight' | 'night';

export interface MoodPreset {
  id: MoodId;
  label: string;
  skyTop: number;
  skyHorizon: number;
  sunGlow: number;
  sunPos: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  fogColor: number;
  fogDensity: number;
  exposure: number;
  atriumGlow: number;
  bollardGlow: number;
  shaftOpacity: number;
  terrainTint: number;
  cardSurface: 'light' | 'dark';
}

export const MOOD_PRESETS: Record<MoodId, MoodPreset> = {
  dawn: {
    id: 'dawn',
    label: 'Golden Dawn',
    skyTop: 0x3b5873,
    skyHorizon: 0xf2cfb0,
    sunGlow: 0xffd7a3,
    sunPos: [28, 12, -16],
    sunColor: 0xffd4a3,
    sunIntensity: 2.0,
    hemiSky: 0xffe4cc,
    hemiGround: 0x8f8072,
    hemiIntensity: 0.78,
    rimColor: 0x9ab8d4,
    rimIntensity: 0.65,
    fogColor: 0xe6cdb5,
    fogDensity: 0.0155,
    exposure: 1.06,
    atriumGlow: 1.6,
    bollardGlow: 0.9,
    shaftOpacity: 0.22,
    terrainTint: 0xd9cdb8,
    cardSurface: 'light',
  },
  morning: {
    id: 'morning',
    label: 'Crisp Morning',
    skyTop: 0x5c8ab0,
    skyHorizon: 0xece6d9,
    sunGlow: 0xfff3d8,
    sunPos: [22, 24, 18],
    sunColor: 0xfff0d4,
    sunIntensity: 2.35,
    hemiSky: 0xeaf3fc,
    hemiGround: 0xc2b8a3,
    hemiIntensity: 0.95,
    rimColor: 0x9ec0db,
    rimIntensity: 0.52,
    fogColor: 0xe7e0d2,
    fogDensity: 0.014,
    exposure: 1.04,
    atriumGlow: 0.45,
    bollardGlow: 0.2,
    shaftOpacity: 0.14,
    terrainTint: 0xded7c6,
    cardSurface: 'light',
  },
  noon: {
    id: 'noon',
    label: 'Midday Clarity',
    skyTop: 0x4b7fa8,
    skyHorizon: 0xe5e9eb,
    sunGlow: 0xffffff,
    sunPos: [8, 34, 16],
    sunColor: 0xfffaf0,
    sunIntensity: 2.5,
    hemiSky: 0xf4f9ff,
    hemiGround: 0xbdb9ad,
    hemiIntensity: 1.02,
    rimColor: 0x9ab8cc,
    rimIntensity: 0.45,
    fogColor: 0xdfe4e6,
    fogDensity: 0.0125,
    exposure: 1.02,
    atriumGlow: 0.28,
    bollardGlow: 0.08,
    shaftOpacity: 0.09,
    terrainTint: 0xd8d6cb,
    cardSurface: 'light',
  },
  atrium: {
    id: 'atrium',
    label: 'Warm Atrium',
    skyTop: 0x557591,
    skyHorizon: 0xe8d9c4,
    sunGlow: 0xffe4b8,
    sunPos: [14, 19, 20],
    sunColor: 0xffe8c2,
    sunIntensity: 1.9,
    hemiSky: 0xfff1dc,
    hemiGround: 0x8f7d68,
    hemiIntensity: 0.88,
    rimColor: 0xd6b07a,
    rimIntensity: 0.55,
    fogColor: 0xdccfc0,
    fogDensity: 0.018,
    exposure: 1.12,
    atriumGlow: 2.9,
    bollardGlow: 0.75,
    shaftOpacity: 0.34,
    terrainTint: 0xd4c8b4,
    cardSurface: 'dark',
  },
  twilight: {
    id: 'twilight',
    label: 'Security Twilight',
    skyTop: 0x0c1824,
    skyHorizon: 0x2f4352,
    sunGlow: 0xc28a58,
    sunPos: [-22, 9, -18],
    sunColor: 0x9cc0e0,
    sunIntensity: 1.05,
    hemiSky: 0x45637d,
    hemiGround: 0x1a1d1f,
    hemiIntensity: 0.62,
    rimColor: 0xd6b07a,
    rimIntensity: 0.72,
    fogColor: 0x121d26,
    fogDensity: 0.018,
    exposure: 1.14,
    atriumGlow: 2.8,
    bollardGlow: 1.9,
    shaftOpacity: 0.28,
    terrainTint: 0x1b2429,
    cardSurface: 'dark',
  },
  night: {
    id: 'night',
    label: 'Executive Nightfall',
    skyTop: 0x060b0e,
    skyHorizon: 0x132026,
    sunGlow: 0x3b586e,
    sunPos: [-16, 20, 14],
    sunColor: 0x7ea4c7,
    sunIntensity: 0.85,
    hemiSky: 0x3b5973,
    hemiGround: 0x161d22,
    hemiIntensity: 0.74,
    rimColor: 0xd6b07a,
    rimIntensity: 0.82,
    fogColor: 0x0a1217,
    fogDensity: 0.0175,
    exposure: 1.24,
    atriumGlow: 3.3,
    bollardGlow: 2.35,
    shaftOpacity: 0.25,
    terrainTint: 0x141e22,
    cardSurface: 'dark',
  },
};

export type CampusBeaconState = 'verified' | 'restricted' | 'warning' | 'neutral';

export interface SceneChapter {
  id: string;
  num: string;
  label: string;
  eyebrow: string;
  title: string;
  body: string;
  align: 'left' | 'right' | 'center' | 'wide';
  focalMm: number; // 36×20.25mm sensor gate -> exact vertical FOV
  rollDeg: number; // subtle cinematic banking in degrees
  mood: MoodId;
  beacon: CampusBeaconState;
  pos: [number, number, number];
  target: [number, number, number];
  mobilePos: [number, number, number];
  mobileFocalMm: number;
  // Narrative visual cues (0..1 interpolated)
  wireframe: number;
  attendanceSculpture: number;
  hashChain: number;
  cta?: {
    primary?: { label: string; href: string };
    secondary?: { label: string; href: string };
  };
  metrics?: { label: string; value: string }[];
  hotspotId?: string;
}

// Sensor height = 20.25 mm (36mm wide 16:9 gate) per control-camera-lenses
export const SENSOR_HEIGHT_MM = 20.25;
export function focalLengthToFov(focalMm: number): number {
  return (2 * Math.atan(SENSOR_HEIGHT_MM / (2 * Math.max(12, focalMm))) * 180) / Math.PI;
}

export const CAMPUS_CHAPTERS: SceneChapter[] = [
  {
    id: 'aerial',
    num: '01',
    label: 'Aerial Campus',
    eyebrow: 'Scene 01 · Establishing Shot',
    title: 'Where presence is architectural.',
    body: 'A continuous 3D academy quadrangle designed around one authoritative PostgreSQL core. Scroll to fly from golden dawn down through the courtyard, atrium, network tower, and governance console.',
    align: 'left',
    focalMm: 26,
    rollDeg: 0,
    mood: 'dawn',
    beacon: 'verified',
    pos: [22.5, 14.5, 29.5],
    target: [-3.4, 2.2, -1.0],
    mobilePos: [25, 18.5, 36],
    mobileFocalMm: 22,
    wireframe: 0,
    attendanceSculpture: 0.12,
    hashChain: 0,
    metrics: [
      { label: 'Identity', value: 'Argon2id + MFA' },
      { label: 'Audit', value: 'SHA-256 Chain' },
      { label: 'Capacity', value: '2,500 Students' },
    ],
    cta: {
      primary: { label: 'Enter Student Portal', href: '/student' },
      secondary: { label: 'Admin Console', href: '/admin' },
    },
  },
  {
    id: 'approach',
    num: '02',
    label: 'Campus Approach',
    eyebrow: 'Scene 02 · Arrival Sequence',
    title: 'Stepped limestone threshold, lit for morning bell.',
    body: 'The camera descends along the arrival causeway lined with bronze path bollards. Every student check-in begins here—authenticated cleanly over HttpOnly sessions and CSRF tokens.',
    align: 'right',
    focalMm: 32,
    rollDeg: -1.1,
    mood: 'morning',
    beacon: 'verified',
    pos: [-1.4, 3.6, 17.5],
    target: [-1.2, 2.4, -1.2],
    mobilePos: [-1.2, 4.6, 22.5],
    mobileFocalMm: 26,
    wireframe: 0,
    attendanceSculpture: 0.18,
    hashChain: 0,
    hotspotId: 'portico',
  },
  {
    id: 'reveal',
    num: '03',
    label: 'Architectural Reveal',
    eyebrow: 'Scene 03 · Tracking Arc',
    title: 'Crafted depth across stone, oak, and bronze.',
    body: 'Gliding across the West Colonnade reveals cantilevered travertine slabs, vertical cedar brise-soleil louvers, and deep shaded galleries—mirroring the calm precision of our interface.',
    align: 'right',
    focalMm: 40,
    rollDeg: 1.8,
    mood: 'morning',
    beacon: 'verified',
    pos: [-14.2, 4.4, 11.2],
    target: [-1.6, 3.3, -2.5],
    mobilePos: [-17.5, 6.2, 15.8],
    mobileFocalMm: 31,
    wireframe: 0.08,
    attendanceSculpture: 0.15,
    hashChain: 0,
    hotspotId: 'colonnade',
  },
  {
    id: 'interior',
    num: '04',
    label: 'Interior Journey',
    eyebrow: 'Scene 04 · Atrium Threshold',
    title: 'Inside the double-height arrival lobby.',
    body: 'Passing beneath the bronze portico into the sunlit glass atrium: curved oak reception desk, floating mezzanine staircase, warm pendant luminaires, and the dedicated student check-in kiosk.',
    align: 'left',
    focalMm: 28,
    rollDeg: 0,
    mood: 'atrium',
    beacon: 'verified',
    pos: [-0.8, 1.9, 3.6],
    target: [-1.5, 1.7, -4.4],
    mobilePos: [-0.9, 2.2, 5.2],
    mobileFocalMm: 23,
    wireframe: 0,
    attendanceSculpture: 0.1,
    hashChain: 0,
    hotspotId: 'atrium',
  },
  {
    id: 'attendance',
    num: '05',
    label: 'Attendance Story',
    eyebrow: 'Scene 05 · Live Pulse Sculpture',
    title: 'One authoritative tap. Zero duplicate records.',
    body: 'Emerging over the basalt reflecting pool, a circular dial of 28 daily columns visualizes server-verified attendance rhythm. Idempotency keys and PostgreSQL unique constraints collapse retry storms into one record.',
    align: 'left',
    focalMm: 38,
    rollDeg: -1.4,
    mood: 'noon',
    beacon: 'verified',
    pos: [9.8, 6.4, 12.6],
    target: [2.4, 1.4, 2.8],
    mobilePos: [12.5, 8.2, 16.5],
    mobileFocalMm: 29,
    wireframe: 0.14,
    attendanceSculpture: 1.0,
    hashChain: 0.1,
    hotspotId: 'pool',
  },
  {
    id: 'security',
    num: '06',
    label: 'Technology & Security',
    eyebrow: 'Scene 06 · Cryptographic Trust Chain',
    title: 'The browser never decides who is on campus.',
    body: 'Around the campanile beacon tower, five suspended glass ledger blocks and bronze conduits trace the exact trust chain: Device → Wi-Fi NAC Gateway → Trusted Proxy → PostgreSQL Core → SHA-256 Hash Chain.',
    align: 'left',
    focalMm: 36,
    rollDeg: 1.1,
    mood: 'twilight',
    beacon: 'neutral',
    pos: [14.8, 9.6, 14.6],
    target: [2.2, 5.1, -2.6],
    mobilePos: [19.8, 10.4, 16.0],
    mobileFocalMm: 31,
    wireframe: 0.92,
    attendanceSculpture: 0.25,
    hashChain: 1.0,
    hotspotId: 'tower',
  },
  {
    id: 'student',
    num: '07',
    label: 'Student Application',
    eyebrow: 'Scene 07 · /student Portal',
    title: 'Built for the 8:15 AM morning rush.',
    body: 'Fast, calm, mobile-first check-in with live server Wi-Fi status, monthly attendance calendar, leave exemptions, notifications, and downloadable CSV history. Animations never block submission.',
    align: 'right',
    focalMm: 36,
    rollDeg: -0.6,
    mood: 'twilight',
    beacon: 'verified',
    pos: [5.4, 4.2, 13.8],
    target: [-1.2, 2.2, -1.6],
    mobilePos: [6.4, 5.2, 18.0],
    mobileFocalMm: 28,
    wireframe: 0.22,
    attendanceSculpture: 0.4,
    hashChain: 0.25,
    cta: {
      primary: { label: 'Open Student Portal', href: '/student' },
    },
  },
  {
    id: 'admin',
    num: '08',
    label: 'Administration',
    eyebrow: 'Scene 08 · /admin Console',
    title: 'Command the entire campus from one clean ledger.',
    body: 'An elevated panoramic overview transitions into the separate, role-scoped enterprise console for Super Admins, Admins, and Teachers—free of visual clutter, built for high-density decisions and audit verification.',
    align: 'wide',
    focalMm: 30,
    rollDeg: 0,
    mood: 'night',
    beacon: 'verified',
    pos: [0.8, 20.5, 25.5],
    target: [0.2, 1.5, -1.2],
    mobilePos: [0.6, 25.0, 32.0],
    mobileFocalMm: 24,
    wireframe: 0.35,
    attendanceSculpture: 0.65,
    hashChain: 0.55,
    cta: {
      primary: { label: 'Open Admin Console', href: '/admin' },
      secondary: { label: 'Student Portal', href: '/student' },
    },
  },
];

export interface HotspotInfo {
  id: string;
  label: string;
  category: string;
  summary: string;
  chapterIndex: number;
}

export const CAMPUS_HOTSPOTS: HotspotInfo[] = [
  {
    id: 'portico',
    label: 'Arrival Portico',
    category: 'Student Threshold',
    summary: 'Cantilevered bronze entry frame welcoming morning arrivals under server-verified campus Wi-Fi.',
    chapterIndex: 1,
  },
  {
    id: 'colonnade',
    label: 'West Colonnade',
    category: 'Architectural Wing',
    summary: 'Honed travertine colonnade and vertical oak brise-soleil louvers engineered for shaded morning light.',
    chapterIndex: 2,
  },
  {
    id: 'atrium',
    label: 'Main Glass Atrium',
    category: 'Interior Check-In',
    summary: 'Double-height reception space housing the arrival desk, floating stair, and attendance check-in plinth.',
    chapterIndex: 3,
  },
  {
    id: 'pool',
    label: 'Reflecting Pulse Court',
    category: 'Attendance Story',
    summary: 'Basalt basin crowned by 28 animated attendance columns representing daily server-verified rhythms.',
    chapterIndex: 4,
  },
  {
    id: 'tower',
    label: 'Campanile Beacon',
    category: 'Network & Audit Core',
    summary: 'Housing the live network attestation lantern and 5-block SHA-256 hash-chained audit conduit.',
    chapterIndex: 5,
  },
];
