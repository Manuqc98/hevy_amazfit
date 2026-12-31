// Rutinas de ejemplo en formato compacto SYNC_ROUTINES (docs §4.1).
// Cubren los 4 tipos soportados (weight_reps, reps_only, duration, weight_duration)
// para probar la app offline antes de sincronizar con Hevy.

export const MOCK_ROUTINES = [
  {
    id: 'mock-upper-body',
    title: 'Upper Body (Demo)',
    exercises: [
      { tid: 'MOCK_AIRBIKE', name: 'Air Bike', type: 'duration', rest: 60, sets: [{ t: 'w', s: 180 }] },
      {
        tid: 'MOCK_BENCH', name: 'Bench Press (Barbell)', type: 'weight_reps', rest: 120,
        sets: [
          { t: 'w', kg: 40, r: 10 },
          { t: 'n', kg: 70, r: 8 },
          { t: 'n', kg: 75, r: 6 }
        ]
      },
      {
        tid: 'MOCK_ROW', name: 'Bent Over Row (Barbell)', type: 'weight_reps', rest: 90,
        sets: [{ t: 'n', kg: 60, r: 10 }, { t: 'n', kg: 60, r: 10 }]
      },
      {
        tid: 'MOCK_PULLUP', name: 'Pull Up', type: 'reps_only', rest: 90,
        sets: [{ t: 'n', r: 10 }, { t: 'n', r: 10 }]
      }
    ]
  },
  {
    id: 'mock-lower-core',
    title: 'Lower & Core (Demo)',
    exercises: [
      {
        tid: 'MOCK_SQUAT', name: 'Squat (Barbell)', type: 'weight_reps', rest: 150,
        sets: [
          { t: 'w', kg: 50, r: 5 },
          { t: 'n', kg: 90, r: 5 },
          { t: 'n', kg: 95, r: 5 }
        ]
      },
      {
        tid: 'MOCK_RDL', name: 'Romanian Deadlift (Dumbbell)', type: 'weight_reps', rest: 90,
        sets: [{ t: 'n', kg: 24, r: 10 }, { t: 'n', kg: 24, r: 10 }]
      },
      {
        tid: 'MOCK_ISO_HOLD', name: 'Weighted Plank (Isometric)', type: 'weight_duration', rest: 60,
        sets: [{ t: 'w', kg: 10, s: 30 }, { t: 'n', kg: 15, s: 45 }, { t: 'n', kg: 15, s: 45 }]
      },
      { tid: 'MOCK_VUP', name: 'V Up', type: 'reps_only', rest: 45, sets: [{ t: 'n', r: 15 }, { t: 'n', r: 15 }] }
    ]
  }
]
