import { bake } from './bake.mjs'

self.onmessage = async ({ data:bytes }) => {
  try {
    const start = performance.now()
    const { instance } = await WebAssembly.instantiate(bytes)
    const compiled = performance.now()
    const data = bake(instance.exports)
    self.postMessage({ data, compileMs:compiled-start, bakeMs:performance.now()-compiled }, [data.buffer])
  } catch (error) {
    self.postMessage({ error:String(error) })
  }
}
