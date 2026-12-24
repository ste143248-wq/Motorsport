import { GLB_TRACK_ORDER, GLB_TRACKS, GlbTrackKey } from './glbTracks';

export const CUSTOM_PIT_CONFIGS_STORAGE_KEY = 'apex_custom_pit_configs';

export interface CustomPitPoint {
  pos: [number, number, number];
  phase: 'entry' | 'pit' | 'exit';
}

export interface TrackPitConfig {
  /** +1 = Destra rispetto al senso di marcia, -1 = Sinistra */
  pitSide: 1 | -1;
  /** Distanza laterale dal centro pista alla fila box davanti ai garage (2.0..25.0) */
  pitLateralDist: number;
  /** Posizione longitudinale centrale sulla spline ruotata (0.0..1.0) */
  pitCenterU: number;
  /** Lunghezza longitudinale della fila 10 garage (0.02..0.25) */
  pitLengthU: number;
  /** Lunghezza dei raccordi ingresso verde e uscita rossa (0.01..0.10) */
  rampLengthU: number;
  /** Sequenza calibrata manuale di punti ingresso / corsia box / uscita */
  customPitPoints?: CustomPitPoint[];
  /** Bordi reali dell'asfalto e tratti cordolo esterno calibrati */
  leftEdgePoints?: [number, number, number][];
  rightEdgePoints?: [number, number, number][];
  curbLimitPoints?: [number, number, number][];
  leftEdgeClosed?: boolean;
  rightEdgeClosed?: boolean;
  leftStrokeLengths?: number[];
  rightStrokeLengths?: number[];
  curbStrokeLengths?: number[];
}

export const DEFAULT_PIT_CONFIG_FALLBACK: TrackPitConfig = {
  pitSide: 1,
  pitLateralDist: 8.4,
  pitCenterU: 0.0,
  pitLengthU: 0.08,
  rampLengthU: 0.03,
};

/**
 * Configurazioni definitive esportate dall'Editor Box 3D (15/15 circuiti calibrati).
 */
export const DEFAULT_TRACK_PIT_CONFIGS: Partial<Record<GlbTrackKey, TrackPitConfig>> = {
  albert_park: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [290.97, 0.97, 719.89], phase: 'entry' }, { pos: [265.86, 0.78, 745.15], phase: 'entry' }, { pos: [251.49, 0.67, 753.69], phase: 'entry' }, { pos: [234.59, 0.54, 756.48], phase: 'entry' }, { pos: [220.10, 0.53, 755.64], phase: 'entry' }, { pos: [210.30, 0.54, 752.17], phase: 'entry' }, { pos: [195.41, 0.59, 740.38], phase: 'entry' }, { pos: [57.08, 1.37, 605.89], phase: 'entry' }, { pos: [45.99, 1.40, 588.60], phase: 'pit' }, { pos: [-118.23, 1.40, 430.34], phase: 'pit' }, { pos: [-141.64, 0.90, 409.17], phase: 'exit' }, { pos: [-151.95, 0.81, 404.40], phase: 'exit' }, { pos: [-195.73, 0.51, 371.60], phase: 'exit' }, { pos: [-211.22, 0.45, 358.04], phase: 'exit' }],
  },
  imola: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [673.31, 0.27, -442.81], phase: 'entry' }, { pos: [641.97, 0.22, -438.70], phase: 'entry' }, { pos: [642.44, 0.18, -440.20], phase: 'entry' }, { pos: [629.40, 0.22, -433.00], phase: 'entry' }, { pos: [614.52, 0.22, -428.17], phase: 'entry' }, { pos: [598.13, 0.34, -420.49], phase: 'entry' }, { pos: [580.64, 0.41, -413.10], phase: 'entry' }, { pos: [564.24, 0.45, -406.96], phase: 'entry' }, { pos: [548.32, 0.45, -402.26], phase: 'entry' }, { pos: [530.50, 0.54, -399.51], phase: 'entry' }, { pos: [505.98, 0.55, -399.14], phase: 'entry' }, { pos: [487.22, 0.72, -397.46], phase: 'entry' }, { pos: [469.08, 0.87, -396.70], phase: 'entry' }, { pos: [453.46, 0.92, -395.96], phase: 'entry' }, { pos: [442.18, 1.10, -402.90], phase: 'pit' }, { pos: [200.85, 1.99, -396.59], phase: 'pit' }, { pos: [179.96, 2.21, -398.92], phase: 'exit' }, { pos: [140.68, 2.39, -405.38], phase: 'exit' }, { pos: [109.83, 2.58, -410.29], phase: 'exit' }, { pos: [74.67, 2.80, -415.61], phase: 'exit' }, { pos: [51.49, 3.01, -420.87], phase: 'exit' }, { pos: [6.40, 3.44, -425.64], phase: 'exit' }, { pos: [-5.91, 3.57, -425.25], phase: 'exit' }, { pos: [-76.31, 4.13, -426.65], phase: 'exit' }],
  },
  barcelona: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [425.32, 16.36, -459.72], phase: 'entry' }, { pos: [445.20, 15.05, -439.36], phase: 'entry' }, { pos: [454.06, 14.35, -425.31], phase: 'entry' }, { pos: [460.14, 13.52, -403.49], phase: 'entry' }, { pos: [458.12, 12.97, -375.61], phase: 'entry' }, { pos: [451.98, 12.49, -352.26], phase: 'entry' }, { pos: [438.84, 12.19, -327.57], phase: 'entry' }, { pos: [404.63, 11.21, -276.71], phase: 'entry' }, { pos: [356.45, 10.14, -203.75], phase: 'entry' }, { pos: [332.64, 9.81, -169.69], phase: 'entry' }, { pos: [310.59, 9.83, -144.30], phase: 'pit' }, { pos: [160.12, 9.74, 88.72], phase: 'pit' }, { pos: [152.92, 9.52, 112.84], phase: 'exit' }, { pos: [118.28, 8.95, 168.05], phase: 'exit' }, { pos: [86.57, 8.01, 224.72], phase: 'exit' }, { pos: [62.69, 6.95, 275.36], phase: 'exit' }],
  },
  silverstone: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [-331.21, 6.39, -647.20], phase: 'entry' }, { pos: [-250.20, 6.66, -738.67], phase: 'entry' }, { pos: [-190.21, 6.65, -790.79], phase: 'entry' }, { pos: [-159.54, 6.68, -803.05], phase: 'entry' }, { pos: [-128.06, 6.89, -804.84], phase: 'entry' }, { pos: [-91.42, 7.13, -809.20], phase: 'pit' }, { pos: [210.35, 8.97, -846.06], phase: 'pit' }, { pos: [243.24, 9.17, -850.83], phase: 'exit' }, { pos: [268.04, 9.28, -845.77], phase: 'exit' }, { pos: [296.48, 9.52, -819.26], phase: 'exit' }, { pos: [336.20, 10.03, -766.85], phase: 'exit' }, { pos: [345.33, 10.26, -738.10], phase: 'exit' }, { pos: [362.70, 10.90, -664.63], phase: 'exit' }, { pos: [369.67, 11.09, -633.35], phase: 'exit' }, { pos: [390.32, 11.60, -545.70], phase: 'exit' }],
  },
  hungaroring: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [158.08, 31.25, 488.50], phase: 'entry' }, { pos: [184.61, 32.67, 514.93], phase: 'entry' }, { pos: [190.59, 33.05, 527.05], phase: 'entry' }, { pos: [193.53, 33.35, 537.57], phase: 'entry' }, { pos: [188.10, 34.08, 560.72], phase: 'entry' }, { pos: [172.97, 34.23, 577.68], phase: 'entry' }, { pos: [157.17, 34.46, 585.67], phase: 'entry' }, { pos: [141.60, 34.53, 587.24], phase: 'entry' }, { pos: [124.72, 34.58, 581.72], phase: 'entry' }, { pos: [108.18, 34.57, 570.84], phase: 'entry' }, { pos: [38.72, 34.54, 511.88], phase: 'entry' }, { pos: [-17.03, 34.46, 478.37], phase: 'entry' }, { pos: [-29.54, 34.34, 460.31], phase: 'pit' }, { pos: [-259.06, 33.66, 270.07], phase: 'pit' }, { pos: [-287.46, 33.16, 252.17], phase: 'exit' }, { pos: [-346.27, 32.13, 213.84], phase: 'exit' }],
  },
  spa: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [-144.60, 48.59, -495.68], phase: 'entry' }, { pos: [-126.36, 48.95, -498.52], phase: 'entry' }, { pos: [-119.51, 49.24, -506.84], phase: 'entry' }, { pos: [-116.31, 49.48, -519.58], phase: 'entry' }, { pos: [-117.86, 49.84, -534.42], phase: 'entry' }, { pos: [-126.93, 50.18, -549.14], phase: 'entry' }, { pos: [-140.26, 50.67, -570.49], phase: 'entry' }, { pos: [-151.51, 51.39, -592.63], phase: 'entry' }, { pos: [-165.45, 52.36, -610.86], phase: 'entry' }, { pos: [-179.93, 53.30, -626.36], phase: 'entry' }, { pos: [-196.07, 54.09, -643.74], phase: 'entry' }, { pos: [-205.71, 54.29, -656.30], phase: 'entry' }, { pos: [-208.50, 54.36, -662.53], phase: 'pit' }, { pos: [-365.71, 56.94, -912.00], phase: 'pit' }, { pos: [-375.41, 57.16, -926.78], phase: 'exit' }, { pos: [-382.24, 57.51, -936.43], phase: 'exit' }, { pos: [-390.60, 58.15, -949.83], phase: 'exit' }, { pos: [-395.66, 58.64, -959.32], phase: 'exit' }, { pos: [-395.19, 58.91, -967.27], phase: 'exit' }, { pos: [-392.66, 59.18, -974.70], phase: 'exit' }, { pos: [-386.74, 59.27, -978.61], phase: 'exit' }, { pos: [-379.23, 59.03, -981.84], phase: 'exit' }, { pos: [-370.93, 58.51, -980.24], phase: 'exit' }, { pos: [-362.28, 57.99, -976.71], phase: 'exit' }, { pos: [-337.75, 56.38, -966.81], phase: 'exit' }, { pos: [-306.27, 54.13, -952.61], phase: 'exit' }, { pos: [-275.10, 51.99, -938.23], phase: 'exit' }, { pos: [-252.78, 50.36, -927.12], phase: 'exit' }, { pos: [-226.95, 48.28, -909.35], phase: 'exit' }, { pos: [-205.69, 46.43, -892.05], phase: 'exit' }, { pos: [-189.89, 45.18, -882.30], phase: 'exit' }, { pos: [-171.46, 44.33, -873.26], phase: 'exit' }, { pos: [-160.37, 44.26, -868.88], phase: 'exit' }],
  },
  zolder: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [81.86, 5.95, -86.25], phase: 'entry' }, { pos: [29.56, 7.26, -49.70], phase: 'entry' }, { pos: [25.93, 7.67, -35.71], phase: 'entry' }, { pos: [27.80, 7.98, -21.34], phase: 'entry' }, { pos: [32.10, 8.58, -1.14], phase: 'entry' }, { pos: [21.65, 9.07, 18.53], phase: 'entry' }, { pos: [-8.16, 9.57, 39.59], phase: 'entry' }, { pos: [-69.16, 9.76, 80.67], phase: 'entry' }, { pos: [-74.26, 9.77, 85.83], phase: 'entry' }, { pos: [-76.50, 9.75, 90.21], phase: 'entry' }, { pos: [-96.86, 9.50, 105.09], phase: 'entry' }, { pos: [-120.18, 9.22, 121.81], phase: 'entry' }, { pos: [-136.87, 8.97, 129.50], phase: 'entry' }, { pos: [-146.18, 8.86, 134.47], phase: 'entry' }, { pos: [-155.00, 8.78, 141.12], phase: 'entry' }, { pos: [-161.04, 8.70, 145.56], phase: 'entry' }, { pos: [-172.55, 8.48, 148.43], phase: 'pit' }, { pos: [-325.30, 6.27, 254.35], phase: 'pit' }, { pos: [-343.48, 5.87, 269.98], phase: 'exit' }, { pos: [-365.14, 5.69, 284.87], phase: 'exit' }, { pos: [-444.78, 5.34, 340.89], phase: 'exit' }, { pos: [-462.09, 5.41, 360.22], phase: 'exit' }, { pos: [-464.28, 5.20, 387.26], phase: 'exit' }, { pos: [-458.30, 4.99, 410.03], phase: 'exit' }, { pos: [-446.30, 4.66, 426.99], phase: 'exit' }, { pos: [-434.22, 4.38, 435.77], phase: 'exit' }, { pos: [-356.37, 2.19, 476.57], phase: 'exit' }, { pos: [-329.65, 1.67, 490.47], phase: 'exit' }, { pos: [-309.94, 1.35, 500.52], phase: 'exit' }, { pos: [-274.22, 0.75, 522.79], phase: 'exit' }],
  },
  nurburgring: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [425.84, 51.19, -702.36], phase: 'entry' }, { pos: [476.45, 52.78, -712.17], phase: 'entry' }, { pos: [528.71, 54.36, -721.89], phase: 'entry' }, { pos: [551.57, 55.08, -722.14], phase: 'entry' }, { pos: [565.23, 55.37, -712.55], phase: 'entry' }, { pos: [576.07, 55.72, -697.83], phase: 'entry' }, { pos: [578.36, 55.99, -678.97], phase: 'entry' }, { pos: [568.99, 56.06, -659.54], phase: 'entry' }, { pos: [555.86, 56.06, -649.26], phase: 'entry' }, { pos: [518.43, 55.86, -608.54], phase: 'entry' }, { pos: [490.06, 55.73, -581.11], phase: 'entry' }, { pos: [446.18, 55.38, -542.51], phase: 'entry' }, { pos: [404.15, 55.02, -494.06], phase: 'entry' }, { pos: [388.45, 54.86, -478.37], phase: 'entry' }, { pos: [378.26, 54.74, -467.45], phase: 'entry' }, { pos: [361.71, 54.67, -457.27], phase: 'pit' }, { pos: [199.19, 52.66, -294.29], phase: 'pit' }, { pos: [136.21, 50.82, -215.77], phase: 'exit' }, { pos: [100.96, 49.97, -169.29], phase: 'exit' }],
  },
  motegi: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [250.94, 29.79, -347.45], phase: 'entry' }, { pos: [247.51, 31.11, -392.48], phase: 'entry' }, { pos: [245.28, 31.59, -410.98], phase: 'entry' }, { pos: [243.06, 31.93, -426.53], phase: 'entry' }, { pos: [243.78, 32.20, -445.89], phase: 'entry' }, { pos: [249.72, 32.32, -454.04], phase: 'entry' }, { pos: [260.55, 32.38, -456.82], phase: 'entry' }, { pos: [268.52, 32.38, -454.20], phase: 'entry' }, { pos: [276.26, 32.28, -447.16], phase: 'entry' }, { pos: [277.47, 32.29, -444.04], phase: 'entry' }, { pos: [276.31, 32.28, -433.78], phase: 'pit' }, { pos: [326.47, 30.35, -251.26], phase: 'pit' }, { pos: [334.46, 29.90, -219.51], phase: 'exit' }, { pos: [348.71, 29.33, -196.09], phase: 'exit' }],
  },
  monza: {
    pitSide: 1,
    pitLateralDist: 10.20,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [-591.12, 1.80, 799.65], phase: 'entry' }, { pos: [-586.94, 2.30, 726.65], phase: 'entry' }, { pos: [-582.47, 2.50, 695.16], phase: 'entry' }, { pos: [-580.37, 2.88, 633.94], phase: 'entry' }, { pos: [-577.66, 2.98, 610.87], phase: 'entry' }, { pos: [-575.23, 3.01, 606.13], phase: 'entry' }, { pos: [-571.65, 3.03, 599.46], phase: 'pit' }, { pos: [-546.72, 4.06, 363.45], phase: 'pit' }, { pos: [-544.97, 4.63, 284.08], phase: 'exit' }, { pos: [-543.16, 4.71, 257.01], phase: 'exit' }, { pos: [-545.23, 5.32, 196.87], phase: 'exit' }, { pos: [-538.92, 5.76, 118.15], phase: 'exit' }, { pos: [-533.20, 6.25, 18.87], phase: 'exit' }],
  },
  marina_bay: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [-575.67, 0.18, -224.65], phase: 'entry' }, { pos: [-626.45, 0.27, -219.85], phase: 'entry' }, { pos: [-638.45, 0.38, -210.94], phase: 'entry' }, { pos: [-657.43, 1.08, -183.46], phase: 'entry' }, { pos: [-672.71, 1.64, -159.15], phase: 'entry' }, { pos: [-678.04, 1.98, -147.48], phase: 'entry' }, { pos: [-677.55, 2.55, -125.82], phase: 'entry' }, { pos: [-672.01, 2.63, -115.83], phase: 'pit' }, { pos: [-625.09, 2.44, 229.08], phase: 'pit' }, { pos: [-625.95, 2.39, 246.99], phase: 'exit' }, { pos: [-625.04, 2.39, 270.54], phase: 'exit' }, { pos: [-623.46, 2.39, 293.93], phase: 'exit' }, { pos: [-621.37, 2.39, 313.79], phase: 'exit' }, { pos: [-617.96, 2.39, 339.52], phase: 'exit' }, { pos: [-611.05, 2.39, 369.96], phase: 'exit' }, { pos: [-604.14, 2.30, 380.87], phase: 'exit' }, { pos: [-587.41, 2.30, 385.76], phase: 'exit' }, { pos: [-564.92, 2.39, 391.47], phase: 'exit' }, { pos: [-550.12, 2.39, 396.57], phase: 'exit' }, { pos: [-538.67, 2.39, 404.95], phase: 'exit' }],
  },
  yas_marina: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [98.57, 4.80, -65.83], phase: 'entry' }, { pos: [89.87, 3.43, -25.91], phase: 'entry' }, { pos: [80.86, 2.87, -12.20], phase: 'entry' }, { pos: [62.34, 2.72, 4.57], phase: 'entry' }, { pos: [37.48, 2.11, 19.05], phase: 'entry' }, { pos: [6.63, 0.99, 35.29], phase: 'entry' }, { pos: [2.75, 2.69, 46.07], phase: 'entry' }, { pos: [-18.13, 0.68, 51.82], phase: 'entry' }, { pos: [-25.14, 1.99, 38.51], phase: 'entry' }, { pos: [-37.01, 2.72, 14.91], phase: 'entry' }, { pos: [-44.38, 2.72, 3.01], phase: 'pit' }, { pos: [-108.57, 2.72, -122.85], phase: 'pit' }, { pos: [-122.46, 2.72, -154.45], phase: 'exit' }, { pos: [-137.96, 3.05, -184.91], phase: 'exit' }, { pos: [-146.05, 3.07, -190.62], phase: 'exit' }, { pos: [-151.54, 3.05, -191.25], phase: 'exit' }],
  },
  bahrain: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [426.76, 0.61, -371.64], phase: 'entry' }, { pos: [417.69, 0.62, -311.00], phase: 'entry' }, { pos: [416.32, 0.55, -269.87], phase: 'entry' }, { pos: [415.72, 0.55, -269.78], phase: 'entry' }, { pos: [410.66, 0.55, -240.26], phase: 'entry' }, { pos: [408.50, 0.55, -224.01], phase: 'entry' }, { pos: [405.94, 0.55, -185.41], phase: 'pit' }, { pos: [389.17, 0.70, 217.95], phase: 'pit' }, { pos: [387.68, 1.31, 289.73], phase: 'exit' }, { pos: [390.74, 1.82, 346.57], phase: 'exit' }, { pos: [393.43, 2.11, 385.17], phase: 'exit' }, { pos: [396.87, 2.13, 401.80], phase: 'exit' }],
  },
  shanghai: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [352.21, 4.98, 231.31], phase: 'entry' }, { pos: [352.16, 4.97, 230.23], phase: 'entry' }, { pos: [309.23, 6.71, 172.07], phase: 'entry' }, { pos: [298.16, 6.68, 173.51], phase: 'entry' }, { pos: [254.09, 5.97, 195.04], phase: 'entry' }, { pos: [193.76, 4.81, 229.23], phase: 'entry' }, { pos: [153.87, 3.88, 251.28], phase: 'entry' }, { pos: [111.24, 3.25, 276.29], phase: 'entry' }, { pos: [97.73, 3.22, 282.42], phase: 'entry' }, { pos: [73.52, 3.13, 287.29], phase: 'entry' }, { pos: [64.80, 3.06, 282.24], phase: 'pit' }, { pos: [-230.51, 3.06, 352.24], phase: 'pit' }, { pos: [-246.96, 2.94, 361.63], phase: 'exit' }, { pos: [-253.04, 2.91, 363.62], phase: 'exit' }, { pos: [-279.22, 2.80, 370.59], phase: 'exit' }, { pos: [-294.97, 2.84, 375.07], phase: 'exit' }, { pos: [-320.62, 2.83, 385.84], phase: 'exit' }, { pos: [-340.40, 2.84, 394.42], phase: 'exit' }, { pos: [-353.46, 2.83, 397.44], phase: 'exit' }],
  },
  suzuka: {
    pitSide: 1,
    pitLateralDist: 8.40,
    pitCenterU: 0.0000,
    pitLengthU: 0.0800,
    rampLengthU: 0.0300,
    customPitPoints: [{ pos: [418.58, 40.43, 9.65], phase: 'entry' }, { pos: [435.12, 38.43, 26.03], phase: 'entry' }, { pos: [442.80, 37.33, 36.01], phase: 'entry' }, { pos: [450.76, 36.18, 47.19], phase: 'entry' }, { pos: [460.28, 34.85, 63.07], phase: 'entry' }, { pos: [471.40, 32.95, 87.23], phase: 'entry' }, { pos: [478.61, 31.30, 109.02], phase: 'entry' }, { pos: [485.35, 29.97, 128.89], phase: 'entry' }, { pos: [487.06, 29.47, 137.21], phase: 'entry' }, { pos: [491.59, 28.34, 158.34], phase: 'entry' }, { pos: [495.18, 27.41, 183.46], phase: 'entry' }, { pos: [493.73, 26.77, 202.93], phase: 'entry' }, { pos: [493.63, 26.48, 215.29], phase: 'entry' }, { pos: [489.94, 25.30, 253.26], phase: 'entry' }, { pos: [486.99, 24.39, 280.69], phase: 'entry' }, { pos: [487.61, 23.89, 295.75], phase: 'entry' }, { pos: [488.55, 23.30, 313.11], phase: 'entry' }, { pos: [489.13, 22.94, 323.71], phase: 'entry' }, { pos: [489.13, 22.47, 337.68], phase: 'entry' }, { pos: [485.32, 22.09, 349.27], phase: 'pit' }, { pos: [483.31, 14.76, 571.65], phase: 'pit' }, { pos: [487.53, 14.55, 578.70], phase: 'exit' }, { pos: [489.67, 13.63, 605.39], phase: 'exit' }, { pos: [490.63, 12.85, 630.21], phase: 'exit' }, { pos: [492.23, 12.32, 645.27], phase: 'exit' }, { pos: [495.76, 11.48, 670.50], phase: 'exit' }, { pos: [497.92, 10.87, 690.32], phase: 'exit' }],
  },
};

export function wrapU(u: number): number {
  return ((u % 1) + 1) % 1;
}

export function signedDeltaU(u: number, refU: number): number {
  let d = wrapU(u) - wrapU(refU);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

export function sanitizePitConfig(raw: Partial<TrackPitConfig> | null | undefined): TrackPitConfig {
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, n));
  };
  const side: 1 | -1 = raw?.pitSide === -1 ? -1 : 1;
  const clean: TrackPitConfig = {
    pitSide: side,
    pitLateralDist: Number(num(raw?.pitLateralDist, DEFAULT_PIT_CONFIG_FALLBACK.pitLateralDist, 2.0, 25.0).toFixed(2)),
    pitCenterU: Number(wrapU(num(raw?.pitCenterU, DEFAULT_PIT_CONFIG_FALLBACK.pitCenterU, 0.0, 1.0)).toFixed(4)),
    pitLengthU: Number(num(raw?.pitLengthU, DEFAULT_PIT_CONFIG_FALLBACK.pitLengthU, 0.02, 0.25).toFixed(4)),
    rampLengthU: Number(num(raw?.rampLengthU, DEFAULT_PIT_CONFIG_FALLBACK.rampLengthU, 0.01, 0.1).toFixed(4)),
  };
  if (Array.isArray(raw?.customPitPoints) && raw.customPitPoints.length >= 2) {
    clean.customPitPoints = raw.customPitPoints;
  }
  if (Array.isArray(raw?.leftEdgePoints) && raw.leftEdgePoints.length >= 2) {
    clean.leftEdgePoints = raw.leftEdgePoints;
  }
  if (Array.isArray(raw?.rightEdgePoints) && raw.rightEdgePoints.length >= 2) {
    clean.rightEdgePoints = raw.rightEdgePoints;
  }
  if (Array.isArray(raw?.curbLimitPoints) && raw.curbLimitPoints.length >= 2) {
    clean.curbLimitPoints = raw.curbLimitPoints;
  }
  if (typeof raw?.leftEdgeClosed === 'boolean') clean.leftEdgeClosed = raw.leftEdgeClosed;
  if (typeof raw?.rightEdgeClosed === 'boolean') clean.rightEdgeClosed = raw.rightEdgeClosed;
  if (Array.isArray(raw?.leftStrokeLengths)) clean.leftStrokeLengths = raw.leftStrokeLengths;
  if (Array.isArray(raw?.rightStrokeLengths)) clean.rightStrokeLengths = raw.rightStrokeLengths;
  if (Array.isArray(raw?.curbStrokeLengths)) clean.curbStrokeLengths = raw.curbStrokeLengths;
  return clean;
}

export function loadCustomPitConfigs(): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const merged: Partial<Record<GlbTrackKey, TrackPitConfig>> = { ...DEFAULT_TRACK_PIT_CONFIGS };
  if (typeof window === 'undefined') return merged;
  try {
    const raw = window.localStorage.getItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY);
    if (!raw) return merged;
    const parsed = JSON.parse(raw) as Record<string, Partial<TrackPitConfig>>;
    if (!parsed || typeof parsed !== 'object') return merged;
    for (const key of GLB_TRACK_ORDER) {
      if (parsed[key] && typeof parsed[key] === 'object') {
        const sanitized = sanitizePitConfig(parsed[key]);
        if (!sanitized.customPitPoints && DEFAULT_TRACK_PIT_CONFIGS[key]?.customPitPoints) {
          sanitized.customPitPoints = DEFAULT_TRACK_PIT_CONFIGS[key]!.customPitPoints;
        }
        merged[key] = sanitized;
      }
    }
  } catch {
    // ignore storage parse/quota issues
  }
  return merged;
}

export function saveCustomPitConfig(
  trackKey: GlbTrackKey,
  config: TrackPitConfig
): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const clean = sanitizePitConfig(config);
  const current = loadCustomPitConfigs();
  const next: Partial<Record<GlbTrackKey, TrackPitConfig>> = {
    ...current,
    [trackKey]: clean,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function getPitConfigForTrack(trackKey?: GlbTrackKey | null): TrackPitConfig | null {
  if (!trackKey) return null;
  const all = loadCustomPitConfigs();
  return all[trackKey] ?? null;
}

export function generateCustomPitConfigsTs(
  configs: Partial<Record<GlbTrackKey, TrackPitConfig>>
): string {
  const entries = GLB_TRACK_ORDER.filter((key) => Boolean(configs[key])).map((key) => {
    const cfg = sanitizePitConfig(configs[key]);
    const label = GLB_TRACKS[key].label;
    return [
      `  // ${label}`,
      `  ${key}: {`,
      `    pitSide: ${cfg.pitSide},`,
      `    pitLateralDist: ${cfg.pitLateralDist},`,
      `    pitCenterU: ${cfg.pitCenterU},`,
      `    pitLengthU: ${cfg.pitLengthU},`,
      `    rampLengthU: ${cfg.rampLengthU},`,
      `  },`,
    ].join('\n');
  });

  const body = entries.length > 0 ? `\n${entries.join('\n')}\n` : '';

  return `import { GLB_TRACK_ORDER, GLB_TRACKS, GlbTrackKey } from './glbTracks';

export const CUSTOM_PIT_CONFIGS_STORAGE_KEY = '${CUSTOM_PIT_CONFIGS_STORAGE_KEY}';

export interface TrackPitConfig {
  /** +1 = Destra rispetto al senso di marcia, -1 = Sinistra */
  pitSide: 1 | -1;
  /** Distanza laterale dal centro pista alla fila box davanti ai garage (2.0..25.0) */
  pitLateralDist: number;
  /** Posizione longitudinale centrale sulla spline ruotata (0.0..1.0) */
  pitCenterU: number;
  /** Lunghezza longitudinale della fila 10 garage (0.02..0.25) */
  pitLengthU: number;
  /** Lunghezza dei raccordi ingresso verde e uscita rossa (0.01..0.10) */
  rampLengthU: number;
}

export const DEFAULT_PIT_CONFIG_FALLBACK: TrackPitConfig = {
  pitSide: 1,
  pitLateralDist: 8.4,
  pitCenterU: 0.0,
  pitLengthU: 0.08,
  rampLengthU: 0.03,
};

export const DEFAULT_TRACK_PIT_CONFIGS: Partial<Record<GlbTrackKey, TrackPitConfig>> = {${body}};

export function wrapU(u: number): number {
  return ((u % 1) + 1) % 1;
}

export function signedDeltaU(u: number, refU: number): number {
  let d = wrapU(u) - wrapU(refU);
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

export function sanitizePitConfig(raw: Partial<TrackPitConfig> | null | undefined): TrackPitConfig {
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, n));
  };
  const side: 1 | -1 = raw?.pitSide === -1 ? -1 : 1;
  return {
    pitSide: side,
    pitLateralDist: Number(num(raw?.pitLateralDist, DEFAULT_PIT_CONFIG_FALLBACK.pitLateralDist, 2.0, 25.0).toFixed(2)),
    pitCenterU: Number(wrapU(num(raw?.pitCenterU, DEFAULT_PIT_CONFIG_FALLBACK.pitCenterU, 0.0, 1.0)).toFixed(4)),
    pitLengthU: Number(num(raw?.pitLengthU, DEFAULT_PIT_CONFIG_FALLBACK.pitLengthU, 0.02, 0.25).toFixed(4)),
    rampLengthU: Number(num(raw?.rampLengthU, DEFAULT_PIT_CONFIG_FALLBACK.rampLengthU, 0.01, 0.1).toFixed(4)),
  };
}

export function loadCustomPitConfigs(): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const merged: Partial<Record<GlbTrackKey, TrackPitConfig>> = { ...DEFAULT_TRACK_PIT_CONFIGS };
  if (typeof window === 'undefined') return merged;
  try {
    const raw = window.localStorage.getItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY);
    if (!raw) return merged;
    const parsed = JSON.parse(raw) as Record<string, Partial<TrackPitConfig>>;
    if (!parsed || typeof parsed !== 'object') return merged;
    for (const key of GLB_TRACK_ORDER) {
      if (parsed[key] && typeof parsed[key] === 'object') {
        merged[key] = sanitizePitConfig(parsed[key]);
      }
    }
  } catch {
    // ignore storage parse/quota issues
  }
  return merged;
}

export function saveCustomPitConfig(
  trackKey: GlbTrackKey,
  config: TrackPitConfig
): Partial<Record<GlbTrackKey, TrackPitConfig>> {
  const clean = sanitizePitConfig(config);
  const current = loadCustomPitConfigs();
  const next: Partial<Record<GlbTrackKey, TrackPitConfig>> = {
    ...current,
    [trackKey]: clean,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_PIT_CONFIGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function getPitConfigForTrack(trackKey?: GlbTrackKey | null): TrackPitConfig | null {
  if (!trackKey) return null;
  const all = loadCustomPitConfigs();
  return all[trackKey] ?? null;
}

export function generateCustomPitConfigsTs(
  configs: Partial<Record<GlbTrackKey, TrackPitConfig>>
): string {
  const entries = GLB_TRACK_ORDER.filter((key) => Boolean(configs[key])).map((key) => {
    const cfg = sanitizePitConfig(configs[key]);
    const label = GLB_TRACKS[key].label;
    return [
      \`  // \${label}\`,
      \`  \${key}: {\`,
      \`    pitSide: \${cfg.pitSide},\`,
      \`    pitLateralDist: \${cfg.pitLateralDist},\`,
      \`    pitCenterU: \${cfg.pitCenterU},\`,
      \`    pitLengthU: \${cfg.pitLengthU},\`,
      \`    rampLengthU: \${cfg.rampLengthU},\`,
      \`  },\`,
    ].join('\\n');
  });
  return \`export const DEFAULT_TRACK_PIT_CONFIGS = {\n\${entries.join('\\n')}\n};\`;
}
`;
}
