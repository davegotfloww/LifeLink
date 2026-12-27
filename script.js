/* ==========================================================================
   LifeLink — interaction layer
   Matches the markup/classes already in index.html (nav-toggle, nav-links,
   .stats .num, .section-head, .step, .pair, .compat-row, .urgent-item, etc.)
   Adds its own minimal stylesheet for new states so the existing <style>
   block in the HTML doesn't need to be touched.
   ========================================================================== */

(function () {
  "use strict";

  const prefersReduced = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  /* ------------------------------------------------------------------ */
  /* 0. Inject the small set of styles the interactions below rely on   */
  /* ------------------------------------------------------------------ */
  function injectStyles() {
    const css = `
      section[id], #top { scroll-margin-top: 100px; }

      @media (max-width: 900px) {
        .nav-links.open {
          display: flex !important;
          position: absolute;
          top: 100%;
          left: 0; right: 0;
          flex-direction: column;
          align-items: flex-start;
          gap: 0;
          background: var(--paper);
          border-bottom: 1px solid var(--hair);
          padding: 4px 24px 20px;
          z-index: 40;
        }
        .nav-links.open li { width: 100%; padding: 14px 0; border-bottom: 1px solid var(--hair); }
        .nav-links.open li:last-child { border-bottom: none; }
      }

      .reveal {
        opacity: 0;
        transform: translateY(18px);
        transition: opacity .7s ease, transform .7s ease;
      }
      .reveal.is-visible { opacity: 1; transform: translateY(0); }

      @media (prefers-reduced-motion: reduce) {
        .reveal { opacity: 1; transform: none; transition: none; }
      }
    `;
    const style = document.createElement("style");
    style.setAttribute("data-source", "script.js");
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* ------------------------------------------------------------------ */
  /* 1. Mobile nav toggle                                                */
  /* ------------------------------------------------------------------ */
  function initNav() {
    const toggle = document.querySelector(".nav-toggle");
    const navLinks = document.querySelector(".nav-links");
    if (!toggle || !navLinks) return;

    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-controls", "nav-links");

    const setOpen = (open) => {
      navLinks.classList.toggle("open", open);
      toggle.classList.toggle("open", open);
      toggle.setAttribute("aria-expanded", String(open));
    };

    toggle.addEventListener("click", () => {
      setOpen(!navLinks.classList.contains("open"));
    });

    navLinks.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => setOpen(false));
    });

    document.addEventListener("click", (e) => {
      if (!navLinks.contains(e.target) && !toggle.contains(e.target))
        setOpen(false);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setOpen(false);
    });

    // header shadow once the page scrolls under it
    const header = document.querySelector("header");
    if (header) {
      const onScroll = () =>
        header.classList.toggle("scrolled", window.scrollY > 8);
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }
  }

  /* ------------------------------------------------------------------ */
  /* 1b. Luxury glass nav: CTA classes, active underline                  */
  /* ------------------------------------------------------------------ */
  function initGlassNav() {
    const header = document.querySelector("header");
    const nav = header?.querySelector("nav.wrap");
    if (!header || !nav) return;

    // Move the Login link from the centre list into the right-hand group.
    const authLink = nav.querySelector('.nav-links a[href="auth.html"]');
    const cta = nav.querySelector(".nav-cta");
    if (authLink && cta) {
      const login = document.createElement("a");
      login.href = "auth.html";
      login.className = "nav-login";
      login.setAttribute("aria-label", authLink.textContent.trim());
      login.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>' +
        "<span>Login</span>";
      cta.prepend(login);
      authLink.closest("li")?.remove();
    }

    // Mark the CTAs: Request blood is the red button, the rest are glass.
    nav.querySelectorAll(".nav-cta > a.btn:not(.home-btn)").forEach((btn) => {
      const red = btn.textContent.trim().toLowerCase().includes("request blood");
      btn.classList.toggle("nav-cta-red", red);
      btn.classList.toggle("nav-cta-ghost", !red);
    });

    // Underline the link for the current page. Section links track on scroll.
    const page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
    nav.querySelectorAll('.nav-links a[href]:not([href^="#"])').forEach((a) => {
      const href = a.getAttribute("href").split("#")[0].split("/").pop().toLowerCase();
      if (href === page) {
        a.classList.add("active");
        a.setAttribute("aria-current", "page");
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* 2. Active nav link tracks the section in view                      */
  /* ------------------------------------------------------------------ */
  function initActiveLinkTracking() {
    const navAnchors = document.querySelectorAll('.nav-links a[href^="#"]');
    if (!navAnchors.length) return;

    const targets = new Map();
    navAnchors.forEach((a) => {
      const id = a.getAttribute("href").slice(1);
      const section = document.getElementById(id);
      if (section) targets.set(section, a);
    });
    if (!targets.size) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const link = targets.get(entry.target);
          if (!link || !entry.isIntersecting) return;
          navAnchors.forEach((a) => a.classList.remove("active"));
          link.classList.add("active");
        });
      },
      { rootMargin: "-40% 0px -50% 0px", threshold: 0 },
    );

    targets.forEach((_link, section) => observer.observe(section));
  }

  /* ------------------------------------------------------------------ */
  /* 3. Scroll-reveal for content blocks                                 */
  /* ------------------------------------------------------------------ */
  function initReveal() {
    const els = document.querySelectorAll(
      ".section-head, .step, .pair, .compat-row, .urgent-item, .stat",
    );
    if (!els.length) return;

    els.forEach((el, i) => {
      el.classList.add("reveal");
      el.style.transitionDelay = prefersReduced ? "0ms" : `${(i % 4) * 70}ms`;
    });

    if (prefersReduced) {
      els.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15 },
    );

    els.forEach((el) => observer.observe(el));
  }

  /* ------------------------------------------------------------------ */
  /* 4. Count-up animation for the stat strip (.stats .num)              */
  /* ------------------------------------------------------------------ */
  function animateNum(el) {
    const firstNode = el.childNodes[0];
    if (!firstNode || firstNode.nodeType !== Node.TEXT_NODE) return;

    const raw = firstNode.textContent.trim();
    const hasComma = raw.includes(",");
    const decimals = (raw.split(".")[1] || "").length;
    const target = parseFloat(raw.replace(/,/g, ""));
    if (Number.isNaN(target)) return;

    if (prefersReduced) return; // leave the printed value as-is

    const format = (n) => {
      const fixed = decimals ? n.toFixed(decimals) : Math.round(n).toString();
      return hasComma
        ? Number(fixed).toLocaleString("en-US", {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          })
        : fixed;
    };

    const duration = 1200;
    const start = performance.now();

    function frame(now) {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      firstNode.textContent = format(target * eased);
      if (p < 1) requestAnimationFrame(frame);
      else firstNode.textContent = format(target);
    }
    requestAnimationFrame(frame);
  }

  function initStatCounters() {
    const statsSection = document.querySelector(".stats");
    if (!statsSection) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.querySelectorAll(".num").forEach(animateNum);
            observer.disconnect();
          }
        });
      },
      { threshold: 0.4 },
    );
    observer.observe(statsSection);
  }

  /* ------------------------------------------------------------------ */
  /* 5. Live-feeling "requested N minutes ago" ticker on urgent items    */
  /* ------------------------------------------------------------------ */
  function initUrgentTimestamps() {
    const subs = document.querySelectorAll(".urgent-item .sub");
    if (!subs.length) return;

    const parsed = [];
    subs.forEach((sub) => {
      const text = sub.textContent;
      const match = text.match(/requested\s+(\d+)\s*(minute|hour)s?\s*ago/i);
      if (!match) return;
      const unitMinutes = /hour/i.test(match[2]) ? 60 : 1;
      parsed.push({
        el: sub,
        prefix: text.slice(0, text.indexOf("requested")),
        minutes: parseInt(match[1], 10) * unitMinutes,
      });
    });
    if (!parsed.length) return;

    const render = (entry) => {
      const m = entry.minutes;
      const label =
        m < 60
          ? `${m} minute${m === 1 ? "" : "s"} ago`
          : `${Math.floor(m / 60)} hour${Math.floor(m / 60) === 1 ? "" : "s"} ago`;
      entry.el.textContent = `${entry.prefix}requested ${label}`;
    };

    setInterval(() => {
      parsed.forEach((entry) => {
        entry.minutes += 1;
        render(entry);
      });
    }, 60000);
  }

  /* ------------------------------------------------------------------ */
  /* 6. Footer year, kept accurate without editing the HTML by hand      */
  /* ------------------------------------------------------------------ */
  function initFooterYear() {
    const line = document.querySelector(".footer-bottom span");
    if (!line) return;
    line.textContent = line.textContent.replace(
      /\d{4}/,
      new Date().getFullYear(),
    );
  }

  /* ------------------------------------------------------------------ */
  /* 7. Local auth flow for donors and hospitals                       */
  /* ------------------------------------------------------------------ */
  function getStoredUsers() {
    try {
      return JSON.parse(localStorage.getItem("lifelinkUsers")) || [];
    } catch (error) {
      return [];
    }
  }

  function saveStoredUsers(users) {
    localStorage.setItem("lifelinkUsers", JSON.stringify(users));
  }

  function getStoredSession() {
    try {
      return JSON.parse(localStorage.getItem("lifelinkCurrentUser"));
    } catch (error) {
      return null;
    }
  }

  function setStoredSession(user) {
    localStorage.setItem("lifelinkCurrentUser", JSON.stringify(user));
  }

  function clearStoredSession() {
    localStorage.removeItem("lifelinkCurrentUser");
  }

  function isAuthPage() {
    const path = window.location.pathname.split("/").pop().toLowerCase();
    return path === "auth.html";
  }

  function renderUserIsland() {
    const headerNav = document.querySelector("header nav.wrap");
    const ctaGroup = headerNav?.querySelector(".nav-cta");
    if (!headerNav || !ctaGroup) return;

    let island = document.getElementById("user-island");
    if (!island) {
      island = document.createElement("div");
      island.id = "user-island";
      island.className = "user-island";
      island.hidden = true;
      headerNav.insertBefore(island, ctaGroup);
    }

    // On the dashboard the profile link opens the update (edit profile) page.
    const page = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    const islandHref = page === "dashboard.html" ? "update.html" : "dashboard.html";
    const islandLabel = page === "dashboard.html" ? "Edit profile" : "Open dashboard";

    const currentUser = getStoredSession();
    const authNavLink = document.querySelector("header .nav-cta a.nav-login");
    const authCta = document.querySelector(
      'header .nav-cta a[href="auth.html"]:not(.nav-login)',
    );

    const footerRequestLink = document.getElementById("footer-request-blood-link");
    const shouldShowFooterRequest = currentUser && currentUser.role === "hospital";
    if (footerRequestLink) {
      const listItem = footerRequestLink.closest("li");
      if (listItem) {
        listItem.hidden = !shouldShowFooterRequest;
      } else {
        footerRequestLink.hidden = !shouldShowFooterRequest;
      }
    }

    if (!currentUser) {
      island.hidden = true;
      if (authNavLink) authNavLink.hidden = false;
      if (authCta) authCta.hidden = false;
      const joinButton = ctaGroup.querySelector(".btn-solid");
      if (joinButton) {
        joinButton.textContent = "Join LifeLink";
        joinButton.setAttribute("href", "auth.html");
      }
      // ensure Become a donor links are visible when not signed in
      document.querySelectorAll('a[href="becomeadonor.html"]').forEach((n) => {
        n.hidden = false;
        n.classList.remove('removed-when-signed');
      });
      // restore Request CTAs to original state when not signed in
      document.querySelectorAll('a').forEach((a) => {
        if (!a.dataset.origText) return;
        a.textContent = a.dataset.origText || a.textContent;
        if (a.dataset.origHref) a.setAttribute('href', a.dataset.origHref);
        a.className = a.dataset.origClass || a.className;
      });
      return;
    }

    const initials = (currentUser.name || "A")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("");

    island.hidden = false;
    island.innerHTML = `
      <a href="${islandHref}" class="user-island-link" aria-label="${islandLabel}" title="${islandLabel}">
        <span id="user-island-initials" class="user-island-initials">${initials || "U"}</span>
      </a>
    `;

    if (authNavLink) authNavLink.hidden = true;
    if (authCta) authCta.hidden = true;

    

    // hide all 'Become a donor' links when a user is signed in
    document.querySelectorAll('a[href="becomeadonor.html"]').forEach((n) => {
      n.hidden = true;
      n.classList.add('removed-when-signed');
    });
  }

  /* ------------------------------------------------------------------ */
  /* 8. Inject a single header home icon (top-right) for non-home pages   */
  /* ------------------------------------------------------------------ */
  function initHeaderHomeIcon() {
    const headerNav = document.querySelector('header nav.wrap');
    if (!headerNav) return;
    if (headerNav.querySelector('.nav-home')) return; // already present

    const a = document.createElement('a');
    a.href = '/';
    a.className = 'nav-home icon-only';
    a.setAttribute('aria-label', 'Home');
    a.innerHTML = `<svg class="icon-house" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 3l9 7h-3v7a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-7H3l9-7z"/></svg>`;

    const ctaGroup = headerNav.querySelector('.nav-cta');
    if (ctaGroup) {
      ctaGroup.parentNode.insertBefore(a, ctaGroup);
    } else {
      headerNav.appendChild(a);
    }
  }

  /* ------------------------------------------------------------------ */
  /* 7b. Bottom tab bar for dashboard app pages (phone layout)          */
  /* ------------------------------------------------------------------ */
  function initAppTabbar() {
    if (document.querySelector(".app-tabbar")) return;

    // The bottom bar replaces the old phone menus (hamburger + floating quick menu).
    document.querySelectorAll(".nav-toggle, #hero-access-toggle").forEach((el) => el.remove());
    document.body.classList.add("has-tabbar");

    const icons = {
      home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/></svg>',
      pulse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12h4l2.5-5.5 4.5 11 2.5-5.5h5.5"/></svg>',
      grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
      drop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5c3.2 4 5.5 6.8 5.5 10a5.5 5.5 0 0 1-11 0c0-3.2 2.3-6 5.5-10z"/></svg>',
      link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/></svg>',
      heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-9.4A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.6c0 5-7 9.4-7 9.4z"/></svg>',
    };

    // One fixed tab set on every page. Only the active tab changes.
    const page = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
    const tabs = [
      { href: "/", label: "Home", icon: icons.home, active: page === "index.html" },
      { href: "link-landing.html", label: "The Link", icon: icons.link, active: page === "link-landing.html" },
      { href: "blood-type-landing.html", label: "Blood types", icon: icons.drop, active: page === "blood-type-landing.html" },
      { href: "urgent-needs-landing.html", label: "Urgent needs", icon: icons.pulse, active: page === "urgent-needs-landing.html" },
      {
        href: "dashboard.html",
        label: "Dashboard",
        icon: icons.grid,
        active: page === "dashboard.html" || page === "hospital-dashboard.html",
      },
    ];

    const bar = document.createElement("nav");
    bar.className = "app-tabbar";
    bar.setAttribute("aria-label", "Quick navigation");
    bar.innerHTML = `
      <div class="app-tabbar-pill">
        ${tabs
          .map(
            (tab) =>
              `<a href="${tab.href}" class="app-tab${tab.active ? " is-active" : ""}"${tab.active ? ' aria-current="page"' : ""} aria-label="${tab.label}" title="${tab.label}">${tab.icon}</a>`,
          )
          .join("")}
      </div>
    `;
    document.body.appendChild(bar);
  }

  function createThemeToggleButton() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-line nav-theme-toggle';
    button.dataset.themeToggle = 'true';
    button.setAttribute('aria-label', 'Toggle theme');
    button.innerHTML = '<span class="theme-toggle-icon" aria-hidden="true">' +
      '<svg class="theme-icon theme-icon-sun" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="12" cy="12" r="4.2" stroke="currentColor" stroke-width="1.8"/>' +
      '<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
      '</svg>' +
      '<svg class="theme-icon theme-icon-moon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5a8.6 8.6 0 1 0 10.7 10.7Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
      '</svg>' +
      '</span>';
    return button;
  }

  function getSavedTheme() {
    try {
      return localStorage.getItem('lifelinkTheme') === 'light' ? 'light' : 'dark';
    } catch (error) {
      return 'dark';
    }
  }

  // Dark is the default; the bottom bar switch can turn on the light theme.
  function applyTheme(theme) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.body.setAttribute('data-theme', next);
    document.documentElement.setAttribute('data-theme', next);

    const toggles = document.querySelectorAll('[data-theme-toggle]');
    toggles.forEach((toggle) => {
      const label = next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
      toggle.setAttribute('aria-pressed', String(next === 'light'));
    });

    try {
      localStorage.setItem('lifelinkTheme', next);
    } catch (error) {
      // storage can be blocked; the page still switches for this visit
    }
  }

  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-theme-toggle]');
    if (!toggle) return;
    event.preventDefault();
    event.stopPropagation();
    applyTheme(getSavedTheme() === 'dark' ? 'light' : 'dark');
  });

  function initThemeToggle() {
    const headerNav = document.querySelector('header nav.wrap');
    if (!headerNav) return;

    let toggle = headerNav.querySelector('[data-theme-toggle]');
    if (!toggle) {
      toggle = createThemeToggleButton();

      const ctaGroup = headerNav.querySelector('.nav-cta');
      if (ctaGroup) {
        ctaGroup.appendChild(toggle);
      } else {
        headerNav.appendChild(toggle);
      }

      // Phone copy of the switch. It is a direct child of the header nav so it
      // stays visible where the .nav-cta button groups are hidden.
      const mobileToggle = createThemeToggleButton();
      mobileToggle.classList.add('nav-theme-toggle-mobile');
      if (ctaGroup) {
        headerNav.insertBefore(mobileToggle, ctaGroup);
      } else {
        headerNav.appendChild(mobileToggle);
      }
    }

    applyTheme(getSavedTheme());
  }

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });

    const text = await response.text();
    let payload = {};
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch (error) {
        payload = {};
      }
    }

    if (!response.ok) {
      throw new Error(payload.error || "Request failed");
    }

    return payload;
  }

  function initAuth() {
    if (isAuthPage() && getStoredSession()) {
      window.location.replace("dashboard.html");
      return;
    }

    const authApp = document.querySelector("[data-auth-app]");
    if (!authApp) return;

    const tabs = authApp.querySelectorAll(".auth-tab");
    const panels = authApp.querySelectorAll(".auth-panel");
    const authForms = authApp.querySelector("[data-auth-forms]");
    const authSession = authApp.querySelector("[data-auth-session]");
    const messageBox = authApp.querySelector("[data-auth-message]");
    const signupForm = document.getElementById("signup-form");
    const loginForm = document.getElementById("login-form");
    const signupRole = document.getElementById("signup-role");
    const donorFields = document.getElementById("donor-fields");
    const hospitalFields = document.getElementById("hospital-fields");
    const logoutBtn = document.getElementById("logout-btn");
    const sessionName = document.getElementById("session-name");
    const sessionRole = document.getElementById("session-role");
    const sessionDetail = document.getElementById("session-detail");
    const loginEmail = document.getElementById("login-email");

    function setMessage(text, type = "success") {
      if (!messageBox) return;
      messageBox.textContent = text;
      messageBox.className = `auth-message ${type}`;
    }

    // Local auth flow for donors and hospitals
    /* ------------------------------------------------------------------ */
    function showTab(target = "login") {
      if (!tabs || !panels) return;
      tabs.forEach((tab) => {
        const isActive = tab.getAttribute("data-tab") === target;
        tab.classList.toggle("active", isActive);
        tab.setAttribute("aria-selected", String(isActive));
      });

      panels.forEach((panel) => {
        const isTarget = panel.getAttribute("data-view") === target;
        panel.hidden = !isTarget;
      });
    }

    function updateRoleFields() {
      const role = signupRole ? signupRole.value : "donor";
      if (donorFields) {
        donorFields.hidden = role !== "donor";
        donorFields.setAttribute("aria-hidden", String(role !== "donor"));
        const bloodInput = donorFields.querySelector("input");
        if (bloodInput) bloodInput.required = role === "donor";
      }
      if (hospitalFields) {
        hospitalFields.hidden = role !== "hospital";
        hospitalFields.setAttribute("aria-hidden", String(role !== "hospital"));
        const hospitalInput = hospitalFields.querySelector("input");
        if (hospitalInput) hospitalInput.required = role === "hospital";
      }
    }

    function renderSession() {
      const currentUser = getStoredSession();
      if (!currentUser) {
        if (authForms) authForms.hidden = false;
        if (authSession) authSession.hidden = true;
        return;
      }

      if (authForms) authForms.hidden = true;
      if (authSession) authSession.hidden = false;

      if (sessionName) sessionName.textContent = currentUser.name;
      if (sessionRole) {
        sessionRole.textContent =
          currentUser.role === "hospital"
            ? "Hospital account ready"
            : "Donor account ready";
      }
      if (sessionDetail) {
        sessionDetail.textContent =
          currentUser.role === "hospital"
            ? `${currentUser.hospitalName || "Hospital partner"} · ${currentUser.location || "Location shared"}`
            : `${currentUser.bloodType || "Blood type available"} · ${currentUser.location || "Location shared"}`;
      }
      // show hospital dashboard link when appropriate
      const dash = document.getElementById("to-dashboard");
      if (dash) {
        if (currentUser.role === "hospital") {
          dash.style.display = "inline-flex";
        } else {
          dash.style.display = "none";
        }
      }
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        showTab(tab.getAttribute("data-tab"));
        setMessage("");
      });
    });

    if (signupRole) {
      signupRole.addEventListener("change", updateRoleFields);
      updateRoleFields();
    }

    if (signupForm) {
      signupForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const formData = new FormData(signupForm);
        const name = String(formData.get("name") || "").trim();
        const role = String(formData.get("role") || "donor");
        const email = String(formData.get("email") || "")
          .trim()
          .toLowerCase();
        const password = String(formData.get("password") || "");
        const confirmPassword = String(formData.get("confirmPassword") || "");
        const location = String(formData.get("location") || "").trim();
        const bloodType = String(formData.get("bloodType") || "").trim();
        const hospitalName = String(formData.get("hospitalName") || "").trim();

        if (!name || !email || !password || !confirmPassword || !location) {
          setMessage(
            "Please complete all required fields before continuing.",
            "error",
          );
          return;
        }

        if (password.length < 6) {
          setMessage("Choose a password with at least 6 characters.", "error");
          return;
        }

        if (password !== confirmPassword) {
          setMessage("Your password confirmation does not match.", "error");
          return;
        }

        if (role === "donor" && !bloodType) {
          setMessage(
            "Please share your blood type so LifeLink can match you effectively.",
            "error",
          );
          return;
        }

        if (role === "hospital" && !hospitalName) {
          setMessage(
            "Please share your hospital name so we can connect you appropriately.",
            "error",
          );
          return;
        }

        try {
          const { user } = await apiRequest("/api/signup", {
            method: "POST",
            body: JSON.stringify({
              name,
              email,
              password,
              role,
              location,
              bloodType: role === "donor" ? bloodType : "",
              hospitalName: role === "hospital" ? hospitalName : "",
              contact: "",
              supportLevel: "ready",
            }),
          });

          setStoredSession(user);
          signupForm.reset();
          updateRoleFields();
          renderSession();
          renderUserIsland();
          setMessage(
            `Welcome aboard, ${user.name}. Your ${role === "hospital" ? "hospital" : "donor"} account is ready.`,
            "success",
          );
          window.location.replace("dashboard.html");
          return;
        } catch (error) {
          const users = getStoredUsers();
          const existing = users.find(
            (entry) => entry.email.toLowerCase() === email,
          );
          if (existing) {
            setMessage(
              "An account with that email already exists. Please log in instead.",
              "error",
            );
            showTab("login");
            if (loginEmail) loginEmail.value = email;
            return;
          }

          const user = {
            id: `${Date.now()}`,
            name,
            role,
            email,
            password,
            location,
            bloodType: role === "donor" ? bloodType : "",
            hospitalName: role === "hospital" ? hospitalName : "",
            createdAt: new Date().toISOString(),
          };

          users.push(user);
          saveStoredUsers(users);
          setStoredSession(user);
          signupForm.reset();
          updateRoleFields();
          renderSession();
          renderUserIsland();
          setMessage(
            `Welcome aboard, ${user.name}. Your ${role === "hospital" ? "hospital" : "donor"} account is ready.`,
            "success",
          );
          window.location.replace("dashboard.html");
        }
      });
    }

    if (loginForm) {
      loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const formData = new FormData(loginForm);
        const email = String(formData.get("email") || "")
          .trim()
          .toLowerCase();
        const password = String(formData.get("password") || "");

        if (!email || !password) {
          setMessage("Enter your email and password to continue.", "error");
          return;
        }

        try {
          const { user } = await apiRequest("/api/login", {
            method: "POST",
            body: JSON.stringify({ email, password }),
          });

          setStoredSession(user);
          renderSession();
          renderUserIsland();
          setMessage(`Welcome back, ${user.name}.`, "success");
          window.location.replace("dashboard.html");
          return;
        } catch (error) {
          const users = getStoredUsers();
          const match = users.find(
            (entry) =>
              entry.email.toLowerCase() === email && entry.password === password,
          );

          if (!match) {
            setMessage(
              "We could not find that account. Please check your details or sign up first.",
              "error",
            );
            return;
          }

          setStoredSession(match);
          renderSession();
          renderUserIsland();
          setMessage(`Welcome back, ${match.name}.`, "success");
          window.location.replace("dashboard.html");
        }
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        clearStoredSession();
        renderSession();
        renderUserIsland();
        setMessage("You have been logged out.");
        showTab("login");
      });
    }

    renderSession();
    renderUserIsland();
    showTab("login");
  }

  /* ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ */
  /* 9. Profile editor (modal) — open, populate, save to localStorage    */
  /* ------------------------------------------------------------------ */
  function initProfileEditor() {
    const modal = document.getElementById('profile-modal');
    const form = document.getElementById('profile-edit-form');
    if (!modal || !form) return;

    const backdropSelector = '[data-close]';

    function setModalOpen(open) {
      modal.setAttribute('aria-hidden', String(!open));
    }

    function populateForm() {
      const sess = getStoredSession();
      if (!sess) return;
      const fields = form.elements;
      fields.name.value = sess.name || '';
      fields.email.value = sess.email || '';
      fields.role.value = sess.role || 'donor';
      fields.location.value = sess.location || '';
      fields.bloodType.value = sess.bloodType || '';
      fields.hospitalName.value = sess.hospitalName || '';
      toggleRoleFields(fields.role.value);
      // support level
      const supportSel = form.querySelector('select[name="supportLevel"]');
      if (supportSel) supportSel.value = sess.supportLevel || 'ready';
    }

    function toggleRoleFields(role) {
      const donorFields = document.getElementById('donor-fields-modal');
      const hospitalFields = document.getElementById('hospital-fields-modal');
      if (donorFields) donorFields.style.display = role === 'donor' ? '' : 'none';
      if (hospitalFields) hospitalFields.style.display = role === 'hospital' ? '' : 'none';
    }

    // open modal when any edit button is clicked
    document.addEventListener('click', (e) => {
      if (e.target && (e.target.id === 'edit-profile-btn' || e.target.closest && e.target.closest('#edit-profile-btn'))) {
        populateForm();
        setModalOpen(true);
      }
    });

    // close handlers
    modal.addEventListener('click', (e) => {
      if (e.target && e.target.matches(backdropSelector)) setModalOpen(false);
    });

    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setModalOpen(false); });

    form.elements.role.addEventListener('change', (e) => toggleRoleFields(e.target.value));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const name = String(fd.get('name') || '').trim();
      const role = String(fd.get('role') || 'donor');
      const location = String(fd.get('location') || '').trim();
      const bloodType = String(fd.get('bloodType') || '').trim();
      const hospitalName = String(fd.get('hospitalName') || '').trim();
      const email = String(fd.get('email') || '').trim().toLowerCase();

      if (!name || !location) return alert('Please complete required fields.');

      // update stored users list and session
      const users = getStoredUsers();
      const idx = users.findIndex(u => (u.email || '').toLowerCase() === email || u.id === (getStoredSession() && getStoredSession().id));
      // collect availability
      const supportLevel = (form.querySelector('select[name="supportLevel"]') || { value: 'ready' }).value;

      const updated = Object.assign({}, getStoredSession() || {}, {
        name, role, location,
        bloodType: role === 'donor' ? bloodType : '',
        hospitalName: role === 'hospital' ? hospitalName : '',
        supportLevel,
      });

      if (idx >= 0) {
        users[idx] = Object.assign({}, users[idx], updated);
      } else {
        users.push(Object.assign({ id: `${Date.now()}`, email }, updated));
      }

      saveStoredUsers(users);
      setStoredSession(updated);
      renderUserIsland();
      // notify any open dashboards to refresh their view
      try {
        window.dispatchEvent(new CustomEvent('lifelink:profile-updated', { detail: updated }));
      } catch (e) {
        // fallback: nothing
      }
      setModalOpen(false);
    });
  }

  /* ------------------------------------------------------------------ */
  /* small scroll nav for update.html                                    */
  /* ------------------------------------------------------------------ */
  function initUpdateScrollNav() {
    const navLinks = document.querySelectorAll('#update-scroll-nav .scroll-nav-link');
    if (!navLinks.length) return;
    navLinks.forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const id = a.getAttribute('href').slice(1);
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });

    const sections = Array.from(document.querySelectorAll('#section-personal, #section-role, #section-profile')).map(l => l.closest('label') || l);
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          navLinks.forEach(n => n.classList.toggle('active', n.getAttribute('href').slice(1) === entry.target.id));
        }
      });
    }, { threshold: 0.45 });
    sections.forEach(s => { if (s) obs.observe(s); });
  }

  document.addEventListener("DOMContentLoaded", () => {
    injectStyles();
    initNav();
    initGlassNav();
    initHeaderHomeIcon();
    initThemeToggle();
    initActiveLinkTracking();
    initReveal();
    initStatCounters();
    initUrgentTimestamps();
    initFooterYear();
    // remember original Request CTA text/href/class so we can restore when needed
    document.querySelectorAll('a').forEach((a) => {
      const txt = (a.textContent || '').trim();
      if (
        txt.toLowerCase().includes('request blood') ||
        a.id === 'footer-request-blood-link' ||
        (a.getAttribute('href') || '').toLowerCase().includes('urgent')
      ) {
        if (!a.dataset.origHref) a.dataset.origHref = a.getAttribute('href') || '';
        if (!a.dataset.origText) a.dataset.origText = txt;
        if (!a.dataset.origClass) a.dataset.origClass = a.className || '';
      }
    });
    renderUserIsland();
    initAppTabbar();
    initAuth();
    initHeroAccess();
    initProfileEditor();
    initUpdateScrollNav();
    // show toast from sessionStorage (after redirect)
    const pendingToast = sessionStorage.getItem('lifelink:toast');
    if (pendingToast) {
      showToast(pendingToast);
      sessionStorage.removeItem('lifelink:toast');
    }
  });

  /* lightweight toast used across pages */
  function showToast(message) {
    if (!message) return;
    let node = document.querySelector('.lifelink-toast');
    if (!node) {
      node = document.createElement('div');
      node.className = 'lifelink-toast';
      document.body.appendChild(node);
    }
    node.textContent = message;
    // show
    requestAnimationFrame(() => node.classList.add('show'));
    // hide after 3s
    clearTimeout(node._hideTimer);
    node._hideTimer = setTimeout(() => {
      node.classList.remove('show');
    }, 3000);
  }

  // show toast when profile updated event dispatched
  window.addEventListener('lifelink:profile-updated', (e) => {
    showToast('Profile updated successfully');
  });

  /* ------------------------------------------------------------------ */
  /* 8. Mobile hero-actions quick access toggle                          */
  /* ------------------------------------------------------------------ */
  function initHeroAccess() {
    const toggle = document.getElementById("hero-access-toggle");
    if (!toggle) return;

    let menu = document.getElementById("hero-action-menu-clone");
    if (!menu) {
      menu = document.createElement("div");
      menu.id = "hero-action-menu-clone";
      menu.className = "hero-action-menu";
      document.body.appendChild(menu);
    }

    const getNavMenuLinks = () => {
      const navLinks = Array.from(document.querySelectorAll('.nav-links a'));
      if (!navLinks.length) return [];

      return navLinks
        .filter((link) => {
          const href = link.getAttribute('href') || '';
          return href !== 'auth.html';
        })
        .map((link) => ({
          label: link.textContent.trim(),
          href: link.getAttribute('href') || '#',
        }));
    };

    const syncMenuContent = () => {
      const links = getNavMenuLinks();
      const menuLinks = links.length
        ? links.map(
            (link) => `<a href="${link.href}" class="btn btn-line on-ink">${link.label}</a>`,
          ).join('')
        : '<a href="index.html" class="btn btn-line on-ink">Home</a>';

      let themeToggle = menu.querySelector('[data-theme-toggle]');
      if (!themeToggle) {
        themeToggle = createThemeToggleButton();
        themeToggle.classList.add('hero-menu-theme-toggle');
      }

      menu.innerHTML = `${themeToggle.outerHTML}${menuLinks}`;

      applyTheme(document.body.getAttribute('data-theme') || localStorage.getItem('lifelinkTheme') || 'light');

      menu.style.background = 'rgba(17, 22, 29, 0.9)';
      menu.style.border = '1px solid rgba(255, 255, 255, 0.12)';
      menu.style.borderRadius = '16px';
      menu.style.boxShadow = '0 18px 40px rgba(21,18,26,0.18)';

      menu.querySelectorAll('a').forEach((link) => {
        link.style.background = 'rgba(255, 255, 255, 0.04)';
        link.style.border = '1px solid rgba(242, 226, 213, 0.18)';
        link.style.color = '#f2e2d5';
        link.style.boxShadow = 'none';
        link.style.borderRadius = '12px';

        link.addEventListener('mouseenter', () => {
          link.style.background = 'linear-gradient(180deg, rgba(230,57,70,0.92), rgba(196,32,47,0.94))';
          link.style.borderColor = '#E63946';
          link.style.color = '#fff7f4';
        });

        link.addEventListener('mouseleave', () => {
          link.style.background = 'rgba(255, 255, 255, 0.04)';
          link.style.borderColor = 'rgba(242, 226, 213, 0.18)';
          link.style.color = '#f2e2d5';
        });

        link.addEventListener('click', closeMenu);
      });
    };

    const positionMenu = () => {
      if (window.innerWidth <= 420) {
        menu.style.left = '12px';
        menu.style.right = '12px';
        menu.style.top = 'auto';
        menu.style.bottom = '16px';
        menu.style.position = 'fixed';
        return;
      }
      const rect = toggle.getBoundingClientRect();
      menu.style.position = 'fixed';
      const top = rect.bottom + 8;
      let left = rect.right - 200;
      if (left + 220 > window.innerWidth) left = window.innerWidth - 220 - 8;
      if (left < 8) left = 8;
      menu.style.top = `${top}px`;
      menu.style.left = `${left}px`;
      menu.style.bottom = 'auto';
    };

    const openMenu = () => {
      syncMenuContent();
      positionMenu();
      document.body.classList.add('hero-actions-open');
      menu.classList.add('open');
      menu.setAttribute('aria-hidden', 'false');
      toggle.setAttribute('aria-expanded', 'true');
    };
    const closeMenu = () => {
      document.body.classList.remove('hero-actions-open');
      menu.classList.remove('open');
      menu.setAttribute('aria-hidden', 'true');
      toggle.setAttribute('aria-expanded', 'false');
    };

    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.body.classList.contains('hero-actions-open')) closeMenu();
      else openMenu();
    });

    document.addEventListener('click', (e) => {
      if (!menu.contains(e.target) && !toggle.contains(e.target)) closeMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeMenu();
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 900) closeMenu();
      if (document.body.classList.contains('hero-actions-open')) positionMenu();
    });
    window.addEventListener('scroll', () => {
      if (document.body.classList.contains('hero-actions-open')) positionMenu();
    }, { passive: true });

    syncMenuContent();
  }
})();
