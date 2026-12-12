// Home is rendered by the retained Home boundary in `_app` so one suspended
// world survives ordinary client-side navigation. This route entry renders
// nothing itself; `_app` shows `RetainedHome` whenever the route is `/`.
export default function Home() { return null }
