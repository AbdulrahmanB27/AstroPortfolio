/**
 * The files the first view of the scene is made of. index.html asks for them before the scene's own code has
 * arrived (tools/page), so they are named here, apart from the code that uses them.
 */
export const HOME_MODELS = ['models/home_terrain.glb', 'models/home_planet.glb', 'models/astronaut.glb', 'models/rocket.glb']
/** What unpacks the models. */
export const DECODER_FILES = ['draco/draco_wasm_wrapper.js', 'draco/draco_decoder.wasm']
