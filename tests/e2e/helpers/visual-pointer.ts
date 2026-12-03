import type { Page } from "@playwright/test";

/** Adds the historical red pointer overlay only to headed visual E2E pages. */
export async function installVisualPointer(page: Page) {
  await page.addInitScript((visual) => {
    if (!visual) return;
    const install = () => {
      if (document.getElementById("gerit-e2e-pointer-style")) return;
      const style = document.createElement("style");
      style.id = "gerit-e2e-pointer-style";
      style.textContent = "#gerit-e2e-pointer{position:fixed;z-index:2147483647;left:0;top:0;width:20px;height:20px;border:2px solid #ff3b30;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%);opacity:0;transition:opacity .08s ease;box-shadow:0 0 0 4px rgba(255,59,48,.22)}#gerit-e2e-pointer.visible{opacity:.9}#gerit-e2e-pointer.clicked{animation:gerit-e2e-click .45s ease-out}@keyframes gerit-e2e-click{0%{box-shadow:0 0 0 3px rgba(255,59,48,.45);transform:translate(-50%,-50%) scale(.8)}100%{box-shadow:0 0 0 15px rgba(255,59,48,0);transform:translate(-50%,-50%) scale(1.2)}}";
      document.head.appendChild(style);
      const pointer = document.createElement("div");
      pointer.id = "gerit-e2e-pointer";
      pointer.setAttribute("aria-hidden", "true");
      pointer.setAttribute("data-motion", "request-animation-frame-damped");
      pointer.style.pointerEvents = "none";
      document.body.appendChild(pointer);
      let targetX = 0;
      let targetY = 0;
      let currentX = 0;
      let currentY = 0;
      let hasPosition = false;
      let animationFrame = 0;
      const animatePointer = () => {
        animationFrame = 0;
        const dx = targetX - currentX;
        const dy = targetY - currentY;
        if (Math.hypot(dx, dy) < 0.35) {
          currentX = targetX;
          currentY = targetY;
        } else {
          currentX += dx * 0.68;
          currentY += dy * 0.68;
        }
        pointer.style.left = `${currentX}px`;
        pointer.style.top = `${currentY}px`;
        if (currentX !== targetX || currentY !== targetY) animationFrame = requestAnimationFrame(animatePointer);
      };
      document.addEventListener("pointermove", (event) => {
        targetX = event.clientX;
        targetY = event.clientY;
        if (!hasPosition) {
          hasPosition = true;
          currentX = targetX;
          currentY = targetY;
          pointer.style.left = `${currentX}px`;
          pointer.style.top = `${currentY}px`;
          pointer.classList.add("visible");
        } else if (!animationFrame) animationFrame = requestAnimationFrame(animatePointer);
      }, true);
      document.addEventListener("pointerdown", () => {
        pointer.classList.remove("clicked");
        void pointer.offsetWidth;
        pointer.classList.add("clicked");
      }, true);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install, { once: true });
    else install();
  }, process.env.E2E_VISUAL === "true");
}
