/* Launcher: arrow keys move the lit game, Enter (or 1/2) plays it. The links work without this script too. */
"use strict";
(() => {
  const games = [...document.querySelectorAll(".game")];
  let lit = 0;
  const light = (i) => { lit = (i + games.length) % games.length; games.forEach((g, n) => g.classList.toggle("lit", n === lit)); };
  const go = (i) => { light(i); games[i].classList.add("pressed"); setTimeout(() => { location.href = games[i].href; }, 120); };
  games.forEach((g, i) => g.addEventListener("mouseenter", () => light(i)));
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (["ArrowDown", "ArrowRight"].includes(e.key)) { light(lit + 1); e.preventDefault(); }
    else if (["ArrowUp", "ArrowLeft"].includes(e.key)) { light(lit - 1); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === " ") { go(lit); e.preventDefault(); }
    else if (/^[1-9]$/.test(e.key) && games[Number(e.key) - 1]) go(Number(e.key) - 1);
  });
})();
