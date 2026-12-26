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
    leftEdgePoints: [[-577.20, 1.26, -137.52], [-540.13, 1.40, -95.79], [-488.27, 1.76, -41.22], [-440.16, 1.18, 1.82], [-417.91, 1.12, 20.99], [-394.04, 0.97, 42.52], [-381.45, 0.89, 59.78], [-370.19, 0.78, 87.55], [-368.44, 0.76, 99.74], [-366.81, 0.66, 116.94], [-369.43, 0.66, 141.22], [-377.60, 0.75, 163.73], [-382.74, 0.86, 172.92], [-387.49, 0.83, 180.63], [-392.47, 0.79, 193.25], [-386.20, 0.78, 208.52], [-374.45, 0.65, 219.00], [-362.86, 0.61, 230.70], [-320.40, 0.55, 272.68], [-272.00, 0.01, 317.71], [-226.54, 0.76, 361.62], [-180.03, 1.07, 407.65], [-135.00, 1.43, 453.67], [-87.73, 1.75, 496.55], [-41.11, 1.91, 543.31], [5.01, 1.78, 587.11], [52.03, 1.60, 629.96], [98.54, 1.40, 675.18], [145.93, 1.32, 719.98], [182.27, 0.99, 755.53], [208.94, 0.96, 772.92], [238.12, 0.92, 774.04], [258.51, 0.97, 768.30], [277.04, 0.97, 752.88], [293.45, 1.07, 732.91], [307.23, 0.97, 716.41], [325.19, 0.99, 693.92], [342.85, 1.21, 675.17], [361.69, 0.99, 702.03], [381.87, 1.01, 730.96], [417.92, 0.76, 795.11], [430.11, 0.84, 815.50], [451.09, 0.93, 853.39], [464.51, 1.08, 867.22], [479.98, 1.08, 876.64], [492.30, 1.19, 880.91], [511.15, 1.29, 882.69], [526.18, 1.35, 880.12], [545.06, 1.40, 872.32], [573.21, 1.51, 860.69], [589.10, 1.65, 853.70], [637.07, 1.83, 833.74], [697.22, 2.09, 809.33], [711.30, 2.02, 803.12], [719.64, 2.08, 800.03], [736.22, 2.07, 787.23], [740.66, 1.93, 765.52], [736.94, 1.94, 749.76], [731.47, 1.82, 735.12], [719.87, 1.87, 698.79], [700.56, 2.29, 632.18], [681.41, 2.26, 572.84], [665.37, 2.53, 520.26], [661.49, 2.60, 507.84], [652.58, 2.54, 484.20], [638.08, 2.40, 446.61], [604.80, 2.08, 394.63], [575.37, 1.94, 365.98], [553.86, 1.82, 348.71], [538.51, 1.70, 335.42], [501.98, 2.02, 306.77], [451.14, 1.91, 266.23], [430.45, 1.97, 251.44], [400.24, 1.83, 226.18], [390.91, 1.83, 220.36], [356.47, 1.67, 225.74], [330.86, 1.40, 229.27], [276.98, 1.49, 237.70], [260.14, 1.51, 230.69], [217.75, 2.10, 193.62], [166.35, 1.46, 152.13], [118.20, 1.40, 108.83], [112.17, 1.40, 102.00], [97.44, 1.52, 85.70], [79.31, 1.62, 59.54], [53.32, 1.68, 15.72], [40.55, 1.51, -18.84], [34.22, 1.44, -37.43], [29.21, 1.40, -56.41], [26.40, 1.41, -66.31], [19.65, 1.51, -120.85], [19.55, 1.51, -130.59], [20.57, 1.62, -161.59], [22.06, 1.54, -183.16], [33.19, 1.40, -248.50], [43.76, 2.03, -311.41], [47.25, 1.62, -337.35], [60.92, 1.65, -365.79], [82.46, 1.85, -386.54], [99.61, 1.98, -397.43], [114.49, 2.07, -401.09], [125.13, 2.23, -403.31], [136.62, 2.29, -415.85], [131.22, 2.26, -444.42], [127.85, 2.25, -464.03], [118.83, 2.14, -507.72], [116.80, 2.14, -519.51], [113.92, 2.05, -533.53], [99.71, 1.87, -598.90], [88.58, 1.67, -659.83], [81.46, 1.65, -684.14], [67.41, 2.66, -721.53], [38.26, 6.30, -760.87], [23.42, 2.13, -775.23], [0.73, 1.92, -792.61], [-16.99, 1.94, -802.17], [-29.45, 1.90, -808.98], [-46.80, 1.83, -815.28], [-70.88, 1.85, -822.60], [-98.00, 2.04, -825.51], [-121.89, 1.55, -825.70], [-144.69, 1.31, -828.48], [-158.65, 1.29, -833.28], [-191.64, 1.34, -851.14], [-215.67, 1.47, -874.40], [-241.58, 1.52, -885.76], [-278.29, 1.40, -861.81], [-334.42, 1.44, -827.16], [-394.69, 1.56, -806.51], [-456.15, 2.15, -782.42], [-506.31, 1.94, -746.70], [-531.91, 2.08, -727.43], [-561.65, 2.26, -705.37], [-584.23, 2.26, -687.71], [-597.43, 2.21, -676.40], [-610.24, 2.11, -654.19], [-608.41, 2.06, -624.53], [-607.42, 1.86, -598.27], [-607.27, 1.83, -587.56], [-606.44, 1.72, -563.50], [-604.79, 6.24, -522.84], [-602.16, 1.09, -485.35], [-600.31, 0.99, -459.99], [-603.20, 1.03, -449.18], [-615.00, 1.03, -435.39], [-650.15, 0.98, -430.33], [-716.69, 1.35, -418.48], [-730.66, 1.41, -413.19], [-738.78, 1.41, -403.56], [-740.04, 1.36, -385.50], [-735.93, 1.29, -376.93], [-722.88, 1.20, -351.98], [-706.74, 1.02, -321.83], [-692.58, 0.86, -297.90], [-684.91, 0.86, -285.32], [-681.30, 0.85, -279.56], [-676.88, 0.75, -273.73], [-655.59, 1.31, -240.77], [-637.62, 0.97, -214.13], [-618.29, 1.09, -188.89], [-614.53, 1.18, -184.20], [-610.41, 1.18, -178.56], [-576.73, 1.25, -136.59], [-88.70, 1.82, 331.88], [-612.78, -1.66, -314.66], [-608.84, -1.66, -310.00], [-191.97, 0.53, 376.44], [-169.99, 0.65, 398.81], [-142.44, 0.86, 424.28], [-106.66, 1.11, 458.65], [-80.23, 1.38, 484.58], [-56.58, 1.51, 507.65], [-47.17, 1.52, 517.18], [9.63, 1.51, 570.82], [104.40, 1.08, 662.37], [116.45, 0.98, 673.69], [138.90, 0.88, 695.00], [165.27, 0.86, 720.86], [173.73, 0.86, 728.78], [187.60, 0.76, 742.01], [202.99, 0.69, 756.41], [225.52, 0.66, 762.18], [238.14, 0.71, 761.78], [237.41, 0.70, 761.98], [248.86, 0.76, 758.99], [255.18, 0.76, 756.01], [267.86, 0.76, 747.31]],
    leftStrokeLengths: [163, 1, 2, 21],
    rightEdgePoints: [[-259.22, 0.11, 312.14], [-308.62, 0.53, 265.42], [-333.83, 0.24, 240.72], [-347.22, 0.32, 227.22], [-374.88, 0.44, 199.86], [-378.10, 0.45, 195.24], [-376.09, 0.44, 187.27], [-367.12, 0.59, 171.39], [-362.01, 0.75, 158.21], [-357.92, 0.86, 144.05], [-355.49, 0.96, 118.05], [-356.34, 1.22, 104.52], [-358.20, 0.97, 90.56], [-360.22, 0.97, 83.43], [-366.02, 1.07, 67.92], [-369.50, 1.05, 62.12], [-376.71, 1.09, 48.29], [-382.62, 1.18, 40.74], [-395.16, 1.20, 27.00], [-414.61, 1.24, 10.80], [-431.36, 1.31, -5.16], [-440.25, 1.29, -12.26], [-477.86, 1.32, -47.06], [-489.65, 1.39, -57.65], [-506.51, 1.44, -75.74], [-521.49, 1.51, -90.68], [-565.78, 1.30, -140.57], [-580.25, 1.29, -157.86], [-592.38, 1.18, -172.44], [-606.89, 1.18, -190.61], [-611.03, 1.18, -196.56], [-618.81, 1.13, -207.17], [-630.01, 0.97, -222.70], [-644.81, 0.85, -244.46], [-680.55, 0.86, -298.79], [-685.79, 0.85, -307.84], [-695.98, 0.94, -324.02], [-717.04, 1.10, -362.15], [-725.98, 1.18, -381.26], [-730.70, 1.25, -392.55], [-723.18, 1.33, -405.67], [-712.12, 1.19, -408.44], [-671.48, 1.18, -414.89], [-620.38, 1.06, -423.79], [-608.43, 1.09, -428.23], [-600.85, 1.13, -435.16], [-589.24, 1.22, -453.96], [-591.39, 1.29, -478.33], [-593.41, 1.44, -518.33], [-596.05, 2.07, -583.58], [-596.76, 1.57, -599.65], [-597.57, 1.67, -606.22], [-598.55, 1.94, -647.71], [-596.46, 1.96, -657.48], [-586.87, 2.05, -673.54], [-557.51, 2.15, -695.56], [-502.75, 1.94, -736.97], [-454.84, 1.83, -770.64], [-395.75, 1.51, -795.02], [-332.31, 1.38, -817.26], [-267.35, 1.24, -854.70], [-243.68, 1.26, -873.20], [-229.44, 1.12, -869.11], [-219.87, 1.09, -857.39], [-198.76, 1.27, -840.61], [-170.53, 1.49, -826.20], [-156.60, 1.51, -820.55], [-146.20, 1.59, -817.51], [-132.57, 1.64, -814.38], [-101.94, 1.62, -813.73], [-80.19, 1.62, -811.87], [-52.09, 1.73, -806.63], [-29.89, 1.83, -797.31], [-10.81, 1.79, -786.20], [14.50, 1.72, -770.96], [45.72, 1.53, -734.17], [53.53, 1.97, -720.73], [62.31, 1.49, -705.20], [69.40, 1.40, -686.39], [76.93, 1.52, -662.85], [82.72, 1.58, -632.15], [87.45, 1.64, -610.13], [89.62, 1.64, -600.26], [102.45, 2.35, -535.60], [108.95, 1.98, -497.50], [115.02, 2.05, -468.71], [119.26, 2.05, -446.28], [125.91, 2.09, -417.11], [109.98, 1.93, -412.34], [100.02, 1.95, -409.78], [77.88, 1.93, -397.26], [53.62, 1.94, -374.76], [40.33, 1.81, -349.45], [33.12, 6.07, -314.38], [23.16, 1.61, -252.06], [11.97, 2.66, -186.75], [10.12, 1.76, -158.61], [9.08, 1.91, -120.24], [10.69, 6.25, -106.44], [11.25, 1.84, -94.00], [15.21, 6.23, -72.80], [17.38, 1.64, -57.55], [37.68, 1.87, 7.10], [69.57, 2.75, 64.74], [83.76, 2.74, 84.76], [109.70, 1.68, 116.03], [130.56, 6.00, 135.75], [156.83, 2.08, 158.73], [208.17, 6.44, 200.73], [233.67, 6.10, 222.51], [269.15, 1.78, 248.97], [327.36, 1.51, 239.58], [373.55, 1.52, 233.82], [391.21, 1.69, 231.02], [399.59, 1.66, 239.45], [406.96, 1.72, 245.01], [414.07, 1.73, 250.83], [419.67, 1.73, 255.76], [441.28, 1.72, 273.64], [489.72, 2.04, 313.16], [539.81, 1.40, 355.67], [584.00, 1.73, 392.24], [597.77, 1.84, 407.59], [626.74, 2.17, 449.04], [650.99, 2.39, 507.26], [654.12, 2.37, 520.09], [683.74, 1.93, 616.59], [689.47, 1.82, 636.31], [707.09, 2.13, 694.45], [725.75, 1.64, 758.50], [728.25, 1.66, 773.18], [721.28, 1.89, 787.81], [697.94, 2.29, 796.94], [638.22, 2.11, 821.69], [577.84, 1.41, 847.57], [548.67, 1.29, 859.42], [527.72, 1.18, 868.53], [513.93, 1.13, 872.24], [485.22, 1.03, 868.17], [465.33, 0.81, 853.89], [453.70, 0.76, 837.51], [445.87, 0.74, 822.69], [431.17, 1.18, 795.81], [403.39, 0.97, 750.19], [397.00, 1.05, 737.36], [369.78, 1.18, 694.49], [358.05, 1.32, 677.44], [349.11, 1.21, 670.54], [330.30, 1.22, 672.22], [313.78, 1.18, 692.50], [300.01, 1.02, 708.00]],
    rightStrokeLengths: [151],
    curbLimitPoints: [[-372.69, 0.41, 200.01], [-372.71, 0.39, 201.33], [-375.92, 0.41, 196.53], [-376.12, 0.46, 191.87], [-374.98, 0.47, 187.79], [-381.71, 0.86, 166.18], [-379.96, 0.85, 162.82], [-378.11, 0.78, 159.52], [-376.96, 0.78, 157.23], [-376.22, 0.78, 154.73], [-375.07, 0.75, 150.44], [-374.01, 0.72, 147.50], [-372.93, 0.67, 143.55], [-372.89, 0.67, 140.51], [-371.63, 0.67, 136.88], [-371.04, 0.67, 134.18], [-370.78, 0.67, 131.62], [-370.74, 0.67, 128.98], [-370.66, 0.67, 126.31], [-370.76, 0.77, 123.76], [-401.17, 1.20, 20.42], [-403.52, 1.33, 18.22], [-405.80, 1.33, 16.13], [-407.68, 1.33, 13.92], [-409.72, 1.33, 11.79], [-412.43, 1.33, 9.83], [-415.55, 1.33, 7.17], [-419.20, 1.37, 4.63], [-421.18, 1.37, 2.82], [-423.63, 1.34, 0.42], [-428.08, 1.33, -4.46], [-435.74, 1.33, -10.89], [-439.54, 1.33, -13.88], [-439.71, 1.37, -16.99], [-725.01, 1.15, -381.71], [-725.85, 1.18, -385.27], [-726.76, 1.19, -388.16], [-727.29, 1.21, -391.02], [-727.12, 1.22, -396.44], [-724.40, 1.26, -401.72], [-721.68, 1.23, -404.35], [-719.20, 1.21, -405.65], [-717.08, 1.19, -407.14], [-716.58, 1.35, -418.87], [-714.16, 1.37, -420.89], [-711.43, 1.39, -421.84], [-708.79, 1.42, -422.17], [-705.83, 1.38, -422.45], [-702.80, 1.37, -422.84], [-697.89, 1.35, -424.10], [-692.36, 1.35, -424.89], [-687.02, 1.35, -425.92], [-683.16, 1.31, -426.74], [-679.15, 1.21, -427.63], [-676.19, 1.18, -427.92], [-619.89, 0.91, -436.91], [-615.96, 0.91, -439.71], [-612.77, 0.91, -441.59], [-610.43, 0.91, -442.97], [-608.58, 0.94, -444.94], [-606.93, 0.95, -448.23], [-605.39, 0.97, -450.74], [-604.16, 0.97, -453.46], [-602.58, 0.95, -456.60], [-601.91, 1.03, -459.15], [-588.72, 1.36, -474.68], [-589.27, 1.40, -478.22], [-589.27, 1.40, -481.25], [-589.39, 1.42, -484.64], [-589.43, 1.44, -487.27], [-589.60, 1.47, -490.43], [-589.94, 1.48, -493.78], [-590.61, 1.51, -498.23], [-591.57, 1.43, -503.15], [-596.60, 1.93, -647.31], [-596.71, 1.90, -650.18], [-595.46, 1.93, -654.17], [-594.70, 1.93, -657.11], [-593.60, 1.93, -659.54], [-592.26, 1.92, -661.73], [-590.85, 1.95, -664.10], [-556.77, 2.33, -710.92], [-576.64, 2.24, -694.60], [-574.46, 2.40, -699.56], [-572.37, 2.41, -701.37], [-569.03, 2.40, -703.83], [-566.46, 2.39, -705.39], [-561.53, 2.42, -708.47], [-558.41, 2.43, -711.17], [-555.15, 2.43, -713.70], [-552.66, 2.37, -715.68], [-548.42, 2.43, -718.72], [-545.43, 2.43, -721.08], [-542.47, 2.35, -723.24], [-538.94, 2.32, -725.95], [-535.68, 2.22, -728.48], [-533.53, 2.20, -730.81], [-530.74, 2.16, -732.84], [-527.27, 2.13, -735.48], [-525.07, 2.08, -736.74], [-523.45, 2.11, -734.54], [-249.41, 1.20, -866.40], [-247.14, 1.21, -867.66], [-244.37, 1.21, -868.60], [-241.34, 1.16, -868.68], [-238.50, 1.12, -868.54], [-235.30, 1.09, -868.05], [-231.63, 1.05, -866.59], [-228.80, 1.06, -865.33], [-225.88, 1.08, -864.03], [-206.53, 1.52, -869.30], [-203.75, 1.50, -865.12], [-200.01, 1.44, -861.93], [-195.87, 1.44, -858.53], [-195.76, 1.44, -860.22], [-194.40, 1.46, -857.58], [-190.26, 1.40, -855.28], [-188.82, 1.37, -853.45], [-184.69, 1.33, -850.36], [-180.81, 1.27, -847.66], [-176.65, 1.22, -844.80], [-171.30, 1.25, -842.30], [-167.81, 1.24, -839.56], [-157.07, 1.33, -835.00], [-154.81, 1.35, -833.75], [-152.15, 1.35, -832.81], [-149.52, 1.35, -832.30], [122.45, 1.95, -427.65], [122.39, 1.93, -421.21], [120.54, 2.01, -416.33], [113.86, 1.93, -413.22], [64.38, 1.64, -366.36], [65.81, 1.74, -368.60], [68.86, 1.73, -370.62], [70.89, 1.76, -372.57], [75.53, 1.77, -377.15], [79.46, 1.79, -380.04], [83.25, 1.77, -383.33], [86.29, 1.77, -385.79], [89.40, 1.88, -387.72], [93.13, 1.83, -389.69], [95.32, 1.93, -391.07], [98.25, 1.94, -393.35], [100.68, 1.99, -394.46], [103.21, 1.99, -395.36], [105.64, 1.99, -396.28], [108.82, 2.10, -397.77], [111.68, 2.10, -398.00], [115.14, 2.09, -398.61], [267.23, 1.47, 232.03], [270.90, 1.47, 232.71], [273.76, 1.46, 233.32], [276.40, 1.47, 234.45], [377.32, 1.51, 235.11], [381.76, 1.58, 234.29], [385.31, 1.58, 234.21], [388.09, 1.58, 234.36], [390.61, 1.60, 234.58], [394.08, 1.69, 235.49], [397.47, 1.69, 238.30], [399.12, 1.67, 240.29], [413.94, 1.94, 234.87], [417.77, 1.89, 238.76], [421.30, 1.98, 240.91], [424.49, 1.99, 243.12], [426.55, 1.99, 245.19], [429.71, 1.99, 247.34], [431.80, 1.99, 248.84], [434.78, 2.03, 251.08], [438.72, 1.98, 253.98], [441.99, 1.97, 256.46], [445.09, 1.99, 259.27], [448.12, 1.93, 261.46], [451.09, 1.99, 263.74], [454.92, 1.93, 266.52], [457.83, 1.95, 268.04], [460.37, 1.96, 269.72], [463.30, 1.93, 272.67], [465.75, 1.99, 275.06], [468.55, 1.94, 276.96], [471.44, 1.94, 279.02], [474.88, 1.94, 281.30], [477.13, 1.94, 282.70], [479.70, 1.94, 284.45], [725.66, 1.63, 766.26], [725.93, 1.58, 768.89], [725.84, 1.64, 772.67], [724.92, 1.64, 776.00], [722.88, 1.69, 780.75], [721.55, 1.73, 782.92], [712.66, 2.10, 803.94], [709.76, 2.10, 806.26], [706.61, 2.11, 808.24], [703.15, 2.14, 810.04], [699.45, 2.15, 811.80], [693.48, 2.15, 814.20], [690.62, 2.11, 815.17], [686.00, 2.04, 816.55], [678.69, 1.97, 819.82], [666.74, 1.93, 824.84], [657.49, 1.88, 827.37], [652.29, 1.93, 831.06], [649.17, 1.93, 832.97], [646.58, 1.91, 833.58], [644.21, 1.92, 834.52], [413.34, 0.78, 792.31], [415.13, 0.78, 795.37], [417.67, 0.78, 799.29], [420.02, 0.81, 803.46], [423.19, 0.87, 809.98], [425.28, 0.89, 812.95], [427.88, 0.89, 816.75], [430.66, 0.89, 821.13], [433.06, 0.89, 825.07], [435.56, 0.89, 830.41], [439.29, 0.89, 837.15], [442.78, 0.89, 842.06], [444.91, 0.91, 844.45], [334.91, 1.06, 685.08], [338.49, 1.06, 683.17], [342.71, 1.06, 682.61], [345.99, 1.06, 683.33], [349.50, 1.06, 686.42], [350.12, 1.03, 689.22], [299.84, 1.10, 704.97], [302.40, 1.12, 702.35], [309.95, 1.23, 692.98], [314.02, 1.26, 687.87], [318.41, 1.22, 684.16], [320.73, 1.23, 681.00], [322.61, 1.23, 678.72], [139.64, 1.10, 717.49], [141.82, 1.13, 721.32], [145.38, 1.09, 724.01], [147.74, 1.06, 725.63], [149.64, 1.11, 727.32], [152.86, 6.12, 730.68], [154.55, 1.07, 732.30], [157.64, 1.11, 734.82], [162.41, 1.11, 738.86], [167.55, 1.11, 743.21], [171.55, 1.11, 746.82], [174.03, 1.01, 748.80], [178.92, 1.06, 751.94], [209.49, 0.74, 755.26], [215.02, 0.65, 757.08], [217.29, 0.62, 758.33], [219.73, 0.62, 759.30], [222.71, 0.62, 759.79], [226.85, 0.62, 760.95], [230.75, 0.62, 761.36], [235.93, 0.65, 761.50], [240.15, 0.71, 760.56]],
    curbStrokeLengths: [5, 15, 14, 9, 12, 10, 9, 7, 1, 19, 9, 17, 4, 18, 4, 8, 23, 6, 15, 13, 6, 7, 13, 9],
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
