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
      // Despedirse UNA vez. Antes decía «Say goodbye in one short sentence» a
      // secas, y el que ya se había despedido antes de pedir la tool lo hacía de
      // nuevo: «Hablamos después, un abrazo. ¡Chau Fran, un abrazo!» (Haiku y
      // Sonnet, 03/12/2026; Opus colgaba primero y no le pasaba).
      return 'The call ends right after this reply. Say goodbye only once: if what you wrote before calling hang_up already says goodbye, write nothing more; if not, say goodbye in one short sentence. Do not call any other tool.';
    },
  },
};
