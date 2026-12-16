// Leaflet's package has no "module" field, so `import 'leaflet'` pulls the CommonJS/UMD build
// (and an optimisation warning). We import the ESM build directly and reuse @types/leaflet for it.
declare module 'leaflet/dist/leaflet-src.esm.js' {
  export * from 'leaflet';
}
