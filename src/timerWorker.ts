// Ticks four times a second. Browsers slow down the timers of a hidden page, but not those of a worker.
setInterval(() => postMessage(null), 250)
