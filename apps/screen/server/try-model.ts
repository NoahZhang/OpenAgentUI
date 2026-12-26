/**
 * Asks the model what people ask of a big screen, and reports how it went, including whether
 * everything stands in one of the four places. What is measured is in examples/city/server/trials.ts.
 *
 *   npm run try-model -w screen                                 the list in flights/asks.ts
 *   npm run try-model -w screen -- --about city                 the one in city/asks.ts
 *   npm run try-model -w screen -- --lang zh-CN                 in Chinese
 *   npm run try-model -w screen -- "Which routes are longest?"  your own; one conversation per sentence
 *   npm run try-model -w screen -- "What is in the air?" "+Only those to Tokyo"     a leading + continues the one before
 *
 * Every run calls the model, may search the web, and is billed to your key.
 */
import { type Asked, ONLINE, tryModel } from '../../../examples/city/server/trials.ts'
import { asks as city } from '../city/asks.ts'
import { asks as flights } from '../flights/asks.ts'
import { checkPlaces } from '../shared/places.ts'
import { SUBJECTS, type SubjectName } from '../subjects.ts'
import { folder, screenConfig } from './options.ts'

await tryModel({
  kinds: {
    flights: { kind: SUBJECTS.flights, asks: flights },
    city: { kind: SUBJECTS.city, asks: city, online: ONLINE },
  } satisfies Record<SubjectName, Asked>,
  config: screenConfig,
  folder,
  check: checkPlaces,
})
