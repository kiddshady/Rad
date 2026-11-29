'use strict';
// La tool de una llamada de voz: colgar.
//
// En una llamada con ElevenLabs Agents (main/telefono.cjs) cortar lo decide el
// agente, como con la tool `end_call` de ElevenLabs, que a Fran le anduvo «muy
// bien» (29/11/2026). Con el cerebro en BlackCode, el agente pide `hang_up`;
// BlackCode anota que este turno cuelga, y cuando el turno termina le pide a
// ElevenLabs su `end_call` (renderer/telefono.js). No hay frase de cierre ni
// palabra clave: eso es de la voz del Echo y la webcam, no de las llamadas.
//
// Solo existe en un turno de una llamada (`run.telefono`, ver motor.cjs): en un
// chat tipeado no aparece.

module.exports = {
  runners: {
    hang_up: async (run) => {
      run.colgar = true;
      return 'The call ends right after this reply. Say goodbye in one short sentence, and do not call any other tool.';
    },
  },
};
