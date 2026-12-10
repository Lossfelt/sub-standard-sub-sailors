// Visuelle forsøk som kan slås av i nettadressen, slik at man kan sammenligne med og uten.
// Eksempel: /?uten=kontur,tekstur  eller  /?uten=alle
const off = new Set(
  (new URLSearchParams(window.location.search).get('uten') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
);
const on = (name) => !off.has('alle') && !off.has(name);

export const fx = {
  outline: on('kontur'), // mørk kant rundt alt som står foran noe annet
  texture: on('tekstur'), // platefuger, nagler, lapper og rust på ubåtene
  shape: on('form'), // detaljert ubåt i stedet for kapsel og bokser
  shading: on('toning'), // mørkere nederst og i sprekker på fjell, søyler, vrak og tare
  motion: on('bevegelse'), // tare som svaier, ubåter som krenger og flagg som blafrer
  beam: on('lyskjegle'), // synlig lyskjegle fra frontlyset
  backdrop: on('bakgrunn'), // bilde av biotopen bak brettet i stedet for fargeovergangen
};
