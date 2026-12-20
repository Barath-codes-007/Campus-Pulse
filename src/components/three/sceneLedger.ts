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
  coveGlow: number;
  shaftOpacity: number;
  starOpacity: number;
  cloudOpacity: number;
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
    fogDensity: 0.0068,
    exposure: 1.04,
    atriumGlow: 1.65,
    bollardGlow: 0.95,
    coveGlow: 0.72,
    shaftOpacity: 0.24,
    starOpacity: 0.08,
    cloudOpacity: 0.28,
    terrainTint: 0xd2c4ae,
    cardSurface: 'light',
  },
  morning: {
    id: 'morning',
    label: 'Crisp Morning',
    skyTop: 0x3b6e9a,
    skyHorizon: 0xeee5d5,
    sunGlow: 0xfff3d8,
    sunPos: [24, 26, 18],
    sunColor: 0xfff1d6,
    sunIntensity: 2.45,
    hemiSky: 0xebf4fd,
    hemiGround: 0xc2b7a2,
    hemiIntensity: 0.94,
    rimColor: 0x9ec0db,
    rimIntensity: 0.56,
    fogColor: 0xe8e0d2,
    fogDensity: 0.0044,
    exposure: 1.02,
    atriumGlow: 0.52,
    bollardGlow: 0.2,
    coveGlow: 0.16,
    shaftOpacity: 0.16,
    starOpacity: 0.0,
    cloudOpacity: 0.24,
    terrainTint: 0xd8d0be,
    cardSurface: 'light',
  },
  noon: {
    id: 'noon',
    label: 'Midday Clarity',
    skyTop: 0x4076a1,
    skyHorizon: 0xe2e8eb,
    sunGlow: 0xffffff,
    sunPos: [10, 36, 16],
    sunColor: 0xfffbf2,
    sunIntensity: 2.6,
    hemiSky: 0xf4f9ff,
    hemiGround: 0xbdb9ad,
    hemiIntensity: 1.05,
    rimColor: 0x9ab8cc,
    rimIntensity: 0.48,
    fogColor: 0xdee4e7,
    fogDensity: 0.0048,
    exposure: 1.0,
    atriumGlow: 0.34,
    bollardGlow: 0.08,
    coveGlow: 0.1,
    shaftOpacity: 0.1,
    starOpacity: 0.0,
    cloudOpacity: 0.2,
    terrainTint: 0xd4d2c6,
    cardSurface: 'light',
  },
  atrium: {
    id: 'atrium',
    label: 'Warm Atrium',
    skyTop: 0x4f6f8a,
    skyHorizon: 0xe8d9c4,
    sunGlow: 0xffe4b8,
    sunPos: [14, 19, 20],
    sunColor: 0xffe8c2,
    sunIntensity: 1.95,
    hemiSky: 0xfff1dc,
    hemiGround: 0x8f7d68,
    hemiIntensity: 0.9,
    rimColor: 0xd6b07a,
    rimIntensity: 0.62,
    fogColor: 0xdccfc0,
    fogDensity: 0.008,
    exposure: 1.08,
    atriumGlow: 3.1,
    bollardGlow: 0.78,
    coveGlow: 1.15,
    shaftOpacity: 0.32,
    starOpacity: 0.0,
    cloudOpacity: 0.2,
    terrainTint: 0xd0c4b0,
    cardSurface: 'dark',
  },
  twilight: {
    id: 'twilight',
    label: 'Security Twilight',
    skyTop: 0x0b1724,
    skyHorizon: 0x2f4354,
    sunGlow: 0xc28a58,
    sunPos: [-22, 9, -18],
    sunColor: 0x9cc0e0,
    sunIntensity: 1.1,
    hemiSky: 0x45637d,
    hemiGround: 0x1a1d1f,
    hemiIntensity: 0.66,
    rimColor: 0xd6b07a,
    rimIntensity: 0.82,
    fogColor: 0x121d26,
    fogDensity: 0.009,
    exposure: 1.12,
    atriumGlow: 3.0,
    bollardGlow: 1.95,
    coveGlow: 1.65,
    shaftOpacity: 0.24,
    starOpacity: 0.68,
    cloudOpacity: 0.14,
    terrainTint: 0x1c262b,
    cardSurface: 'dark',
  },
  night: {
    id: 'night',
    label: 'Executive Nightfall',
    skyTop: 0x050a0e,
    skyHorizon: 0x132029,
    sunGlow: 0x3b586e,
    sunPos: [-16, 20, 14],
    sunColor: 0x7ea4c7,
    sunIntensity: 0.92,
    hemiSky: 0x3b5973,
    hemiGround: 0x161d22,
    hemiIntensity: 0.78,
    rimColor: 0xd6b07a,
    rimIntensity: 0.88,
    fogColor: 0x0a1217,
    fogDensity: 0.0095,
    exposure: 1.18,
    atriumGlow: 3.4,
    bollardGlow: 2.35,
    coveGlow: 1.9,
    shaftOpacity: 0.22,
    starOpacity: 0.95,
    cloudOpacity: 0.08,
    terrainTint: 0x152024,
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
    body: 'A continuous 3D academy quadrangle designed around one authoritative PostgreSQL core. Scroll to fly from golden dawn down through the courtyard, atrium, network tower, and dedicated outdoor parking court.',
    align: 'left',
    focalMm: 26,
    rollDeg: 0,
    mood: 'dawn',
    beacon: 'verified',
    pos: [34.5, 19.5, 36.5],
    target: [5.5, 2.2, 2.0],
    mobilePos: [40.0, 24.0, 44.0],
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
    body: 'The camera glides along the campus boulevard past the crosswalk and stepped travertine arrival stairs lined with bronze handrails.',
    align: 'right',
    focalMm: 32,
    rollDeg: -0.8,
    mood: 'morning',
    beacon: 'verified',
    pos: [-1.4, 4.2, 23.5],
    target: [-1.5, 2.8, -1.2],
    mobilePos: [-1.2, 5.2, 28.5],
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
    body: 'Gliding across the West Colonnade reveals cantilevered travertine slabs, vertical cedar brise-soleil louvers, and deep shaded galleries.',
    align: 'right',
    focalMm: 38,
    rollDeg: 1.2,
    mood: 'morning',
    beacon: 'verified',
    pos: [-20.5, 5.4, 15.0],
    target: [-2.8, 3.6, -2.5],
    mobilePos: [-24.0, 7.2, 20.0],
    mobileFocalMm: 30,
    wireframe: 0.06,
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
    body: 'Passing beneath the wood-slat portico canopy into the sunlit glass atrium: curved oak reception desk, floating mezzanine staircase, warm pendant luminaires, and student check-in kiosk.',
    align: 'left',
    focalMm: 28,
    rollDeg: 0,
    mood: 'atrium',
    beacon: 'verified',
    pos: [-1.0, 2.2, 3.8],
    target: [-1.6, 1.9, -4.4],
    mobilePos: [-1.0, 2.5, 5.8],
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
    body: 'Emerging over the basalt reflecting pool, a circular dial of 28 daily columns visualizes server-verified attendance rhythm.',
    align: 'left',
    focalMm: 38,
    rollDeg: -0.9,
    mood: 'noon',
    beacon: 'verified',
    pos: [12.0, 6.8, 13.8],
    target: [5.2, 1.6, 4.4],
    mobilePos: [14.5, 8.4, 17.5],
    mobileFocalMm: 29,
    wireframe: 0.1,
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
    body: 'Around the campanile beacon tower, five suspended glass ledger blocks and bronze conduits trace the exact trust chain from campus gateway to SHA-256 hash-chained audit logs.',
    align: 'left',
    focalMm: 36,
    rollDeg: 0.8,
    mood: 'twilight',
    beacon: 'neutral',
    pos: [16.5, 10.8, 16.5],
    target: [4.2, 6.0, -2.8],
    mobilePos: [21.0, 11.8, 18.5],
    mobileFocalMm: 30,
    wireframe: 0.85,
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
    body: 'Fast, calm, mobile-first check-in with live server Wi-Fi verification, admin-managed biometric policy status, monthly calendar, leave requests, and downloadable CSV history.',
    align: 'right',
    focalMm: 34,
    rollDeg: -0.5,
    mood: 'twilight',
    beacon: 'verified',
    pos: [8.4, 5.4, 17.2],
    target: [-1.2, 2.4, -1.6],
    mobilePos: [10.0, 6.6, 21.5],
    mobileFocalMm: 28,
    wireframe: 0.18,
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
    body: 'An elevated panoramic overview revealing the academic quadrangle, landscaped green buffer, separate outdoor parking lot, and campus avenue.',
    align: 'wide',
    focalMm: 28,
    rollDeg: 0,
    mood: 'night',
    beacon: 'verified',
    pos: [14.0, 26.0, 38.0],
    target: [7.5, 1.2, 2.5],
    mobilePos: [14.0, 32.0, 46.0],
    mobileFocalMm: 22,
    wireframe: 0.3,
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
  {
    id: 'east_wing',
    label: 'East Academic Annex',
    category: 'Senior Classrooms',
    summary: 'Glass-walled annex wing framed with horizontal bronze brise-soleil canopies completing the quadrangle.',
    chapterIndex: 4,
  },
  {
    id: 'parking',
    label: 'Outdoor Parking Lot',
    category: 'Separate Perimeter Lot',
    summary: 'Dedicated asphalt parking lot situated 5m east of the main building plinth with landscaped buffer, entry/exit lane markings, ADA stall, wheel stops, lamp standards, and pedestrian crosswalk.',
    chapterIndex: 0,
  },
];
