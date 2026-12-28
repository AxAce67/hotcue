// Shows how far the page has been read, and where its sections begin.
const player = document.querySelector(".player");
const track = player.querySelector(".track");
const length = () => Math.max(document.documentElement.scrollHeight - innerHeight, 1);

function move() {
  const at = Math.min(Math.max(scrollY / length(), 0), 1);
  track.style.setProperty("--at", at.toFixed(4));
  const cues = [...track.querySelectorAll("[data-cue]")];
  const now = cues.findLast((cue) => Number(cue.style.getPropertyValue("--cue")) <= at + 0.001);
  for (const cue of cues) cue.classList.toggle("now", cue === now);
}

function place() {
  for (const cue of track.querySelectorAll("[data-cue]")) {
    const section = document.getElementById(cue.dataset.cue);
    const top = cue.dataset.cue === "top" ? 0 : section.getBoundingClientRect().top + scrollY;
    cue.style.setProperty("--cue", Math.min(top / length(), 1).toFixed(4));
  }
  move();
}

player.hidden = false;
addEventListener("scroll", move, { passive: true });
new ResizeObserver(place).observe(document.body);
addEventListener("resize", place);
place();
