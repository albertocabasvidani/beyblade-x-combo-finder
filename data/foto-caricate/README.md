# Foto caricate a mano

Qui si caricano le foto delle parti che nessuna fonte scaricabile dà. Quali servono, e con che nome,
lo dice [docs/foto-da-caricare.md](../../docs/foto-da-caricare.md).

- Nome del file: l'id della parte, come indicato nella lista (`afc.png`). Formati: png, jpg, jpeg, webp.
- Il pezzo da solo, possibilmente su fondo uniforme; per una blade la vista dall'alto.
- Una foto va sul sito e nei caroselli solo dopo che il modello l'ha guardata e ha confermato che è quel
  pezzo (passo 0 di `/update-parts`). Il verdetto sta in `data/foto-caricate.json`.
- Per sostituire una foto si carica un file con lo stesso nome: torna in verifica da sola.
