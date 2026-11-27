import { animate, inView, stagger } from "./motion.js";
const REVEAL_SELECTORS = [".card", ".svc", ".bk-sum"];
const STAGGER_SELECTORS = [".grid", ".svc-list", ".bk-steps"];
let animeReady = null;
const loadAnime = () => animeReady || (animeReady = import("./anime.js"));

function animateHero() {
  const hero = document.querySelector("section.hero, section.bk-hero, section.vto-hero");
  if (!hero || hero.dataset.animated) return;
  hero.dataset.animated = "1";
  const badge = hero.querySelector(".badge, .eyebrow");
  const title = hero.querySelector("h1");
  const sub = hero.querySelector("p.mut");
  const ctas = hero.querySelectorAll(".btn, a.btn, button.btn");
  if (badge) animate(badge, { opacity: [0, 1], y: [-15, 0] }, { duration: 0.5 });
  if (title) animate(title, { opacity: [0, 1], y: [-40, 0] }, { delay: 0.1, duration: 0.8, easing: "ease-out" });
  if (sub) animate(sub, { opacity: [0, 1], y: [20, 0] }, { delay: 0.35, duration: 0.6 });
  if (ctas.length) animate(ctas, { opacity: [0, 1], scale: [0.9, 1] }, { delay: 0.5, duration: 0.45 });
}

function setupReveal(root = document) {
  REVEAL_SELECTORS.forEach((sel) => {
    root.querySelectorAll(sel).forEach((el) => {
      if (el.dataset.reveal) return;
      el.dataset.reveal = "1";
      el.style.opacity = "0";
      inView(el, () => {
        animate(el, { opacity: [0, 1], y: [30, 0] }, { duration: 0.6, easing: "ease-out" });
      }, { amount: 0.15 });
    });
  });
}

function setupStagger(root = document) {
  STAGGER_SELECTORS.forEach((sel) => {
    root.querySelectorAll(sel).forEach((grid) => {
      if (grid.dataset.staggered) return;
      grid.dataset.staggered = "1";
      const children = Array.from(grid.children);
      if (!children.length) return;
      children.forEach((c) => (c.style.opacity = "0"));
      inView(grid, () => {
        animate(children, { opacity: [0, 1], y: [20, 0] }, { delay: stagger(0.06), duration: 0.5 });
      }, { amount: 0.1 });
    });
  });
}
/*
async function animateBrand() {
  const candidates = document.querySelectorAll("header a, nav a, .nav a, .navbar a, .brand, .logo");
  let target = null;
  candidates.forEach((el) => {
    if (!target && /karua/i.test(el.textContent) && el.textContent.trim().length < 30) target = el;
  });
  if (!target || target.dataset.letterAnimated) return;
  target.dataset.letterAnimated = "1";
  const text = target.textContent.trim();
  target.textContent = "";
  text.split("").forEach((ch) => {
    const s = document.createElement("span");
    s.className = "letter";
    s.style.display = "inline-block";
    s.innerHTML = ch === " " ? "&nbsp;" : ch;
    target.appendChild(s);
  });
  const { animate: a, stagger: st } = await loadAnime();
  a(target.querySelectorAll(".letter"), {
    translateY: [-20, 0], opacity: [0, 1],
    delay: st(35), duration: 600, ease: "outElastic(1, .6)",
  });
}
*/
function initAll(root = document) {
  animateHero(); setupReveal(root); setupStagger(root);
}

window.addEventListener("load", () => {
  initAll();
  new MutationObserver(() => initAll()).observe(document.body, { childList: true, subtree: true });
  console.log("[karua] animations.js aktif");
});
