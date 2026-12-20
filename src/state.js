/**
 * Les modes sont des interrupteurs indépendants. `target` est l'identifiant
 * WhatsApp de la personne ciblée, ou null quand le ciblage est désactivé.
 */
export function createState() {
  return {
    quiz: false,
    discreet: false,
    audio: false,
    image: false,
    target: null,
  };
}

export function resetState(state) {
  state.quiz = false;
  state.discreet = false;
  state.audio = false;
  state.image = false;
  state.target = null;
  return state;
}

export function hasActiveMode(state) {
  return Boolean(state?.quiz || state?.audio || state?.image);
}

export function snapshotState(state) {
  return {
    quiz: Boolean(state?.quiz),
    discreet: Boolean(state?.discreet),
    audio: Boolean(state?.audio),
    image: Boolean(state?.image),
    target: state?.target || null,
  };
}
