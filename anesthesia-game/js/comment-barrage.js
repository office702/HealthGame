/* 每条弹幕走完整个视口，同一行留出足够间距。 */
(() => {
  let layer;
  let cleanup;

  function stop(host) {
    if (!layer || (host && layer.parentNode !== host)) return;
    clearTimeout(cleanup);
    layer.remove();
    layer = undefined;
  }

  function play(notes, host = document.body) {
    stop();
    if (!notes.length) return;

    layer = document.createElement('ul');
    layer.className = 'comment-barrage';
    layer.setAttribute('aria-label', '弹幕');
    for (const {author, text} of notes) {
      const line = document.createElement('li');
      const name = document.createElement('b');
      name.textContent = author;
      line.append(name, ' ' + text);
      layer.append(line);
    }
    host.append(layer);

    const width = layer.clientWidth;
    const speed = Math.max(105, width / 6);
    const laneReady = Array(6).fill(0);
    let lastEntry = -.7;
    let lastExit = 0;
    const textWidths = Array.from(layer.children, line => line.offsetWidth);
    Array.from(layer.children).forEach((line, index) => {
      const lane = index % laneReady.length;
      const delay = Math.max(lastEntry + .7, laneReady[lane]);
      const duration = (width + textWidths[index]) / speed;
      laneReady[lane] = delay + (textWidths[index] + 36) / speed;
      lastEntry = delay;
      lastExit = Math.max(lastExit, delay + duration);
      line.style.setProperty('--lane', lane);
      line.style.setProperty('--delay', `${delay}s`);
      line.style.setProperty('--duration', `${duration}s`);
    });
    layer.classList.add('playing');
    cleanup = setTimeout(stop, Math.ceil(lastExit * 1000) + 100);
  }

  window.CommentBarrage = {play, stop};
})();
