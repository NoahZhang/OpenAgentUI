import type { StyleSpecification } from 'maplibre-gl'

const ground = (light: boolean): StyleSpecification['layers'][number] => ({
  id: 'ground',
  type: 'background',
  paint: { 'background-color': light ? '#EEF2F6' : '#080A0D' },
})

/**
 * Off by default, so that the map also works where there is no way out to a tile server. Set
 * VITE_TILES to a tile address such as https://…/{z}/{x}/{y}.png, and VITE_TILES_CREDIT to the
 * credit its owner asks for. For a public launch in mainland China use a service with a map
 * approval number (审图号), in the CGCS2000 or WGS84 system: tiles in GCJ-02 are off by some
 * hundred metres there.
 */
const tiles = import.meta.env.VITE_TILES
export const HAS_TILES = Boolean(tiles) && tiles !== 'off'

export const mapStyle = (light: boolean): StyleSpecification =>
  HAS_TILES
    ? {
        version: 8,
        sources: {
          base: {
            type: 'raster',
            tiles: [tiles!],
            tileSize: 256,
            maxzoom: 18,
            attribution: import.meta.env.VITE_TILES_CREDIT ?? '',
          },
        },
        // Without colour and faint, to sit behind the data.
        layers: [
          ground(light),
          {
            id: 'base',
            type: 'raster',
            source: 'base',
            paint: {
              'raster-saturation': -1,
              ...(light ? { 'raster-opacity': 0.5 } : { 'raster-brightness-max': 0.32, 'raster-opacity': 0.75 }),
              'raster-contrast': 0.15,
            },
          },
        ],
      }
    : { version: 8, sources: {}, layers: [ground(light)] }
