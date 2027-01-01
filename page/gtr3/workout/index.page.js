import { workoutMethods, initialWorkoutState } from './screen'

// Llegada por reloadPage (atrás desde el resumen). Abrir una rutina desde el
// listado no pasa por aquí: se desliza dentro de la página de inicio.
Page(
  Object.assign({}, workoutMethods, {
    state: initialWorkoutState(),
    build() {
      this.openWorkout(null)
    },
    onDestroy() {
      this.destroyWorkoutScreen()
    }
  })
)
