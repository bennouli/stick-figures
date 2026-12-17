// Runs the scheduler heartbeat off the main thread.
// Timers in a worker are not throttled like main-thread timers when the UI is busy.
let timer: ReturnType<typeof setInterval> | undefined

self.onmessage = (e: MessageEvent<{ type: 'start'; interval: number } | { type: 'stop' }>) => {
  if (e.data.type === 'start') {
    clearInterval(timer)
    timer = setInterval(() => self.postMessage('tick'), e.data.interval)
  } else {
    clearInterval(timer)
    timer = undefined
  }
}
