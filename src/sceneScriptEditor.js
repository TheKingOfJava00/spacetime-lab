export function setupSceneScriptEditor(panel, execute) {
  const input = panel.querySelector("#sceneScriptInput");
  const gutter = panel.querySelector("#sceneScriptLines");
  const text = panel.querySelector("#sceneScriptText");
  const overlay = text.parentElement;
  const status = panel.querySelector("#sceneScriptStatus");
  const run = panel.querySelector("#runSceneScript");
  const completed = new Set();
  const rowEnding = /^[ \t;\r]*(?:\/\/.*)?$/;
  let source, rows = [], resumeOffset = 0, resumeLine = 1;
  let selectedLine = 1, started = false, running = false, hasCheckpoint = false;

  function align() {
    gutter.style.transform = `translateY(${-input.scrollTop}px)`;
    text.style.transform = `translate(${-input.scrollLeft}px, ${-input.scrollTop}px)`;
    overlay.style.width = input.clientWidth + "px";
    overlay.style.height = input.clientHeight + "px";
  }

  function paint(reveal = false) {
    let last = 0;
    for (const line of completed) last = Math.max(last, line);
    const marked = started ? last : selectedLine;
    for (const [index, button] of Array.from(gutter.children).entries()) {
      const line = index + 1;
      const done = completed.has(line);
      button.classList.toggle("executed", done);
      button.setAttribute("aria-pressed", String(line === marked));
      button.tabIndex = line === (marked || selectedLine) ? 0 : -1;
      text.children[index].classList.toggle("executed", done);
    }
    if (reveal && marked && input.clientHeight) {
      const rowHeight = gutter.children[marked - 1].offsetHeight;
      const top = 9 + (marked - 1) * rowHeight;
      if (top < input.scrollTop) input.scrollTop = top - 9;
      else if (top + rowHeight > input.scrollTop + input.clientHeight)
        input.scrollTop = top + rowHeight - input.clientHeight + 9;
    }
    align();
  }

  function chooseLine(line) {
    if (running) return;
    selectedLine = resumeLine = line;
    resumeOffset = rows.slice(0, line - 1).reduce((sum, row) => sum + row.length + 1, 0);
    for (const done of completed) if (done >= line) completed.delete(done);
    started = false;
    hasCheckpoint = false;
    status.textContent = "";
    status.classList.remove("error");
    paint(true);
  }

  function refresh() {
    if (source === input.value) return;
    const updated = input.value;
    const nextRows = updated.split("\n");
    const reset = source !== undefined && source.slice(0, resumeOffset) !== updated.slice(0, resumeOffset);
    let changedLine = 1;
    if (reset) {
      while (changedLine <= nextRows.length && nextRows[changedLine - 1] === rows[changedLine - 1])
        changedLine++;
    }
    source = updated;
    rows = nextRows;
    while (gutter.children.length > rows.length) {
      gutter.lastElementChild.remove();
      text.lastElementChild.remove();
    }
    for (let i = gutter.children.length; i < rows.length; i++) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.line = i + 1;
      button.textContent = i + 1;
      button.setAttribute("aria-label", `Počni od reda ${i + 1}`);
      gutter.appendChild(button);
      text.appendChild(document.createElement("div"));
    }
    for (const [index, row] of rows.entries()) text.children[index].textContent = row;
    if (reset) {
      chooseLine(Math.min(changedLine, rows.length));
      return;
    }
    if (hasCheckpoint) {
      const tail = source.slice(resumeOffset).split("\n", 1)[0];
      if (rowEnding.test(tail)) completed.add(resumeLine);
      else completed.delete(resumeLine);
    }
    paint();
  }

  input.addEventListener("input", refresh);
  input.addEventListener("scroll", align);
  new ResizeObserver(align).observe(input);
  gutter.addEventListener("click", event => {
    const button = event.target.closest("[data-line]");
    if (button) chooseLine(Number(button.dataset.line));
  });
  gutter.addEventListener("keydown", event => {
    if (running || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === "ArrowUp" ? -1 : 1;
    const line = Math.max(1, Math.min(rows.length, Number(event.target.dataset.line) + step));
    chooseLine(line);
    gutter.children[line - 1].focus({ preventScroll: true });
  });
  run.addEventListener("click", () => {
    if (running) return;
    refresh();
    running = run.disabled = input.readOnly = true;
    started = true;
    status.textContent = "";
    status.classList.remove("error");
    paint();
    const execution = execute(source, resumeOffset);

    function advance() {
      try {
        const step = execution.next();
        if (!step.done) {
          const { line, endLine, end } = step.value;
          resumeOffset = end;
          resumeLine = endLine;
          hasCheckpoint = true;
          for (let done = line; done < endLine; done++) completed.add(done);
          const tail = source.slice(end).split("\n", 1)[0];
          if (rowEnding.test(tail)) completed.add(endLine);
          paint(true);
          requestAnimationFrame(advance);
          return;
        }
        const { count, names } = step.value;
        status.textContent = count
          ? `Izvršenih komandi: ${count}.${names.length ? " Dodato: " + names.join(", ") + "." : ""}`
          : "Nema preostalih komandi.";
      } catch (error) {
        status.textContent = error.message + (error.appliedCommands
          ? ` · Izvršeno pre greške: ${error.appliedCommands}.` : "");
        status.classList.add("error");
      }
      running = run.disabled = input.readOnly = false;
    }
    requestAnimationFrame(advance);
  });
  refresh();
  return { refresh, get resumeOffset() { return resumeOffset; } };
}
