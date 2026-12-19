(() => {
  'use strict';

  const docEl = document.documentElement;
  const reducedMotionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const prefersReducedMotion = () => Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /* ==========================================================================
     1. Initialisation html.js & état de page (fondu depuis #0A0A0A)
     ========================================================================== */

  docEl.classList.remove('no-js');
  docEl.classList.add('js');

  function initPageState() {
    const body = document.body;
    if (!body || !body.hasAttribute('data-page-state')) {
      return;
    }

    let isReady = false;
    const setReady = () => {
      if (isReady) {
        return;
      }
      isReady = true;
      body.dataset.pageState = 'ready';
    };

    if (prefersReducedMotion() || typeof window.requestAnimationFrame !== 'function') {
      setReady();
      return;
    }

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(setReady);
    });

    window.setTimeout(setReady, 300);
  }

  /* ==========================================================================
     2. Navigation interne fiable (a[href^="#"] hors deep-links #offre-*)
     ========================================================================== */

  function initSmoothAnchors() {
    const DEEP_LINK_PREFIX = '#offre-';

    document.addEventListener('click', (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const link = event.target instanceof Element
        ? event.target.closest('a[href^="#"]')
        : null;
      if (!link) {
        return;
      }

      const href = link.getAttribute('href') || '';
      if (href.length < 2 || href.startsWith(DEEP_LINK_PREFIX)) {
        return;
      }

      let targetId = href.slice(1);
      try {
        targetId = decodeURIComponent(targetId);
      } catch {
        // Conserve l'identifiant brut si le décodage échoue
      }

      const target = document.getElementById(targetId);
      if (!target) {
        return;
      }

      event.preventDefault();

      target.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start'
      });

      try {
        if (
          window.history &&
          typeof window.history.pushState === 'function' &&
          window.location.hash !== href
        ) {
          window.history.pushState(null, '', href);
        }
      } catch {
        // Ignore en prévisualisation intégrée ou iframe sandboxée
      }

      const hadTabIndex = target.hasAttribute('tabindex');
      if (!hadTabIndex) {
        target.setAttribute('tabindex', '-1');
      }

      if (typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
      }

      if (!hadTabIndex) {
        target.addEventListener(
          'blur',
          () => {
            target.removeAttribute('tabindex');
          },
          { once: true }
        );
      }
    });
  }

  /* ==========================================================================
     3. Hero vidéo (assets/hero.mp4) + fallback slideshow coupes franches
     ========================================================================== */

  function initHeroMedia() {
    const wrap = document.querySelector('[data-hero-slides]');
    if (!wrap) {
      return;
    }

    const slides = Array.from(wrap.querySelectorAll('[data-hero-slide]'));
    const veil = wrap.querySelector('[data-hero-veil]');
    const progressBar = document.querySelector('[data-progress="hero"] [data-progress-bar]');
    const videoSrc = wrap.dataset.heroVideo || '';
    const posterSrc = wrap.dataset.heroPoster || '';
    const parsedInterval = Number.parseInt(wrap.dataset.heroInterval || '2400', 10);
    const intervalMs = Number.isFinite(parsedInterval) && parsedInterval >= 800 ? parsedInterval : 2400;
    const cutDurationMs = 180;

    const setProgress = (ratio) => {
      if (!progressBar) {
        return;
      }
      progressBar.style.setProperty('--progress', clamp(ratio, 0, 1).toFixed(4));
    };


    let inView = true;
    let mode = 'none';
    let videoEl = null;
    let rafId = 0;

    let activeSlide = 0;
    let slideElapsed = 0;
    let lastTickTime = 0;
    let isCutting = false;
    let cutTimeoutId = 0;

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tickVideoProgress = () => {
      if (mode !== 'video' || !videoEl || !inView || document.hidden) {
        rafId = 0;
        return;
      }

      if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
        setProgress(videoEl.currentTime / videoEl.duration);
      }
      rafId = window.requestAnimationFrame(tickVideoProgress);
    };

    const showSlide = (index) => {
      for (let i = 0; i < slides.length; i += 1) {
        slides[i].classList.toggle('is-active', i === index);
      }
    };

    const triggerSlideCut = () => {
      if (isCutting || slides.length < 2) {
        return;
      }
      isCutting = true;
      if (veil) {
        veil.classList.add('is-cutting');
      }

      cutTimeoutId = window.setTimeout(() => {
        activeSlide = (activeSlide + 1) % slides.length;
        showSlide(activeSlide);
        slideElapsed = 0;
        setProgress(0);

        window.requestAnimationFrame(() => {
          if (veil) {
            veil.classList.remove('is-cutting');
          }
          isCutting = false;
        });
      }, cutDurationMs);
    };

    const tickSlideshow = (now) => {
      if (mode !== 'slideshow' || !inView || document.hidden) {
        rafId = 0;
        lastTickTime = 0;
        return;
      }

      if (!lastTickTime) {
        lastTickTime = now;
      }

      const delta = Math.min(now - lastTickTime, 100);
      lastTickTime = now;

      if (!isCutting) {
        slideElapsed += delta;
        setProgress(slideElapsed / intervalMs);
        if (slideElapsed >= intervalMs) {
          triggerSlideCut();
        }
      }

      rafId = window.requestAnimationFrame(tickSlideshow);
    };

    const startSlideshowFallback = () => {
      if (mode === 'slideshow') {
        return;
      }

      stopLoop();

      if (videoEl && videoEl.parentNode) {
        videoEl.pause();
        videoEl.parentNode.removeChild(videoEl);
      }
      videoEl = null;

      if (slides.length < 2) {
        mode = 'none';
        setProgress(0);
        return;
      }

      mode = 'slideshow';
      activeSlide = 0;
      slideElapsed = 0;
      lastTickTime = 0;
      showSlide(0);
      setProgress(0);

      if (inView && !document.hidden) {
        rafId = window.requestAnimationFrame(tickSlideshow);
      }
    };

    const syncPlayback = () => {
      const shouldRun = inView && !document.hidden;

      if (mode === 'video' && videoEl) {
        if (shouldRun) {
          const playPromise = videoEl.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              // Lecture refusee (economie d'energie...) : on reessaiera au premier geste,
              // le fallback slideshow ne prend le relais que si rien ne demarre.
            });
          }
          if (!rafId) {
            rafId = window.requestAnimationFrame(tickVideoProgress);
          }
        } else {
          videoEl.pause();
          stopLoop();
        }
        return;
      }

      if (mode === 'slideshow') {
        if (shouldRun) {
          if (!rafId) {
            lastTickTime = 0;
            rafId = window.requestAnimationFrame(tickSlideshow);
          }
        } else {
          stopLoop();
          if (cutTimeoutId) {
            window.clearTimeout(cutTimeoutId);
            cutTimeoutId = 0;
            isCutting = false;
            if (veil) {
              veil.classList.remove('is-cutting');
            }
          }
        }
      }
    };

    if (videoSrc) {
      const video = document.createElement('video');
      video.className = 'hero-video';
      video.src = videoSrc;
      if (posterSrc) {
        video.poster = posterSrc;
      }
      video.autoplay = true;
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.setAttribute('muted', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('autoplay', '');
      video.setAttribute('loop', '');
      video.setAttribute('aria-hidden', 'true');

      video.addEventListener('error', () => {
        startSlideshowFallback();
      });

      if (veil) {
        wrap.insertBefore(video, veil);
      } else {
        wrap.appendChild(video);
      }

      videoEl = video;
      mode = 'video';
      syncPlayback();

      const tryPlay = () => {
        if (video.paused) {
          const attempt = video.play();
          if (attempt && typeof attempt.catch === 'function') {
            attempt.catch(() => {});
          }
        }
      };
      tryPlay();
      window.addEventListener('touchstart', tryPlay, { passive: true });
      window.addEventListener('scroll', tryPlay, { passive: true });
      window.setTimeout(() => {
        if (mode === 'video' && video.paused && video.readyState < 3) {
          startSlideshowFallback();
        }
      }, 2500);
    } else {
      startSlideshowFallback();
    }

    const heroSection = wrap.closest('.hero') || wrap;
    if (typeof window.IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            inView = entry.isIntersecting;
            syncPlayback();
          }
        },
        { threshold: 0 }
      );
      observer.observe(heroSection);
    }

    document.addEventListener('visibilitychange', syncPlayback);
  }

  /* ==========================================================================
     4. Rails bleed-right : boucle infinie permanente, non contrôlable, droite -> gauche
     ========================================================================== */

  function initRails() {
    const rails = Array.from(document.querySelectorAll('[data-rail]'));
    if (!rails.length) {
      return;
    }

    const MAX_CLONE_SETS = 4;
    const SPEED_BY_RAIL = {
      vitrine: 200,
      custom: 175,
      avis: 40,
      wallet: 155
    };
    const DEFAULT_SPEED = 170;

    for (const rail of rails) {
      const railKey = rail.dataset.autoplayRail || rail.dataset.rail || '';
      const speedPxPerSec = SPEED_BY_RAIL[railKey] || DEFAULT_SPEED;
      const progressBar = railKey
        ? document.querySelector(`[data-progress="${railKey}"] [data-progress-bar]`)
        : null;
      const track = document.createElement('div');
      track.className = 'rail-track';
      while (rail.firstChild) {
        track.appendChild(rail.firstChild);
      }
      rail.appendChild(track);

      const originalUnits = Array.from(track.children).filter(
        (el) => el.classList && el.classList.contains('media-unit')
      );

      const firstOriginal = originalUnits[0] || null;
      let firstClone = null;
      let cloneSets = 0;
      let loopWidth = 0;

      let driftRaf = 0;
      let lastFrameTime = 0;
      let railStarted = false;
      let virtualScroll = rail.scrollLeft;

      const appendCloneSet = () => {
        if (!originalUnits.length || cloneSets >= MAX_CLONE_SETS) {
          return false;
        }
        const fragment = document.createDocumentFragment();
        let setFirst = null;

        for (const unit of originalUnits) {
          const clone = unit.cloneNode(true);
          clone.setAttribute('aria-hidden', 'true');
          clone.dataset.railClone = 'true';
          if (clone.hasAttribute('data-reveal-media')) {
            clone.classList.add('is-revealed');
          }
          if (!setFirst) {
            setFirst = clone;
          }
          fragment.appendChild(clone);
        }

        track.appendChild(fragment);
        if (!firstClone) {
          firstClone = setFirst;
        }
        cloneSets += 1;
        return true;
      };

      const measureLoop = () => {
        if (!firstOriginal || !firstClone) {
          loopWidth = 0;
          return;
        }

        const measured = firstClone.getBoundingClientRect().left - firstOriginal.getBoundingClientRect().left;
        loopWidth = measured > 0 ? measured : 0;

        while (
          loopWidth > 0 &&
          (track.scrollWidth - rail.clientWidth) < loopWidth + 120 &&
          appendCloneSet()
        ) {
          // Garantit une largeur scrollable supérieure au cycle complet
        }
      };

      const wrapPosition = (value) => {
        if (loopWidth <= 0) {
          return Math.max(0, value);
        }
        return ((value % loopWidth) + loopWidth) % loopWidth;
      };

      const writeProgress = (scrollLeft) => {
        if (!progressBar) {
          return;
        }
        if (loopWidth > 0) {
          const ratio = clamp(wrapPosition(scrollLeft) / loopWidth, 0, 1);
          progressBar.style.setProperty('--progress', ratio.toFixed(4));
          return;
        }
        const maxScroll = track.scrollWidth - rail.clientWidth;
        if (maxScroll <= 1) {
          progressBar.style.setProperty('--progress', '1');
          return;
        }
        progressBar.style.setProperty('--progress', clamp(scrollLeft / maxScroll, 0, 1).toFixed(4));
      };

      const setManualLock = (locked) => {
        if (locked) {
          rail.style.overflowX = 'hidden';
          rail.style.touchAction = 'pan-y';
          rail.style.overscrollBehaviorX = 'none';
          rail.style.scrollSnapType = 'none';
          rail.style.cursor = 'default';
          rail.style.userSelect = 'none';
        } else {
          rail.style.overflowX = '';
          rail.style.touchAction = '';
          rail.style.overscrollBehaviorX = '';
          rail.style.scrollSnapType = '';
          rail.style.cursor = '';
          rail.style.userSelect = '';
        }
      };

      const stopDrift = () => {
        if (driftRaf) {
          window.cancelAnimationFrame(driftRaf);
          driftRaf = 0;
        }
        lastFrameTime = 0;
      };

      const tickDrift = (now) => {
        if (loopWidth <= 0) {
          stopDrift();
          return;
        }

        if (!lastFrameTime) {
          lastFrameTime = now;
          driftRaf = window.requestAnimationFrame(tickDrift);
          return;
        }

        const dtMs = Math.min(now - lastFrameTime, 50);
        lastFrameTime = now;

        virtualScroll += speedPxPerSec * (dtMs / 1000);
        if (virtualScroll >= loopWidth) {
          virtualScroll -= loopWidth;
        }

        track.style.transform = `translate3d(${-virtualScroll}px, 0, 0)`;
        writeProgress(virtualScroll);

        driftRaf = window.requestAnimationFrame(tickDrift);
      };

      const syncDrift = () => {

        if (!firstClone && originalUnits.length >= 2) {
          appendCloneSet();
        }
        measureLoop();
        setManualLock(true);

        if (loopWidth > 0 && !driftRaf && railStarted) {
          virtualScroll = wrapPosition(virtualScroll);
          lastFrameTime = 0;
          driftRaf = window.requestAnimationFrame(tickDrift);
        }
      };

      // Bloque tout défilement manuel horizontal tout en laissant le scroll vertical libre
      rail.addEventListener(
        'wheel',
        (event) => {
          if (prefersReducedMotion()) {
            return;
          }
          if (
            Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
            (event.shiftKey && event.deltaY !== 0)
          ) {
            event.preventDefault();
          }
        },
        { passive: false }
      );

      rail.addEventListener('dragstart', (event) => {
        event.preventDefault();
      });

      rail.addEventListener('keydown', (event) => {
        if (prefersReducedMotion()) {
          return;
        }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
        }
      });

      rail.addEventListener(
        'scroll',
        () => {
          if (prefersReducedMotion()) {
            writeProgress(rail.scrollLeft);
            return;
          }
          if (Math.abs(rail.scrollLeft - virtualScroll) > 2) {
            rail.scrollLeft = virtualScroll;
          }
        },
        { passive: true }
      );

      window.addEventListener(
        'resize',
        () => {
          if (firstClone) {
            measureLoop();
            virtualScroll = wrapPosition(virtualScroll);
            if (!prefersReducedMotion()) {
              rail.scrollLeft = virtualScroll;
            }
          }
          writeProgress(prefersReducedMotion() ? rail.scrollLeft : virtualScroll);
        },
        { passive: true }
      );

      if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', syncDrift);
      }

      if (typeof window.IntersectionObserver === 'function') {
        const railObserver = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting && !railStarted) {
                railStarted = true;
                syncDrift();
                railObserver.disconnect();
              }
            }
          },
          { threshold: 0.08 }
        );
        railObserver.observe(rail);
      } else {
        railStarted = true;
      }

      syncDrift();
      writeProgress(virtualScroll);
    }
  }

  /* ==========================================================================
     5. Vidéos automatiques ([data-auto-video]) selon visibilité & onglet
     ========================================================================== */

  function initAutoVideos() {
    const videos = Array.from(document.querySelectorAll('[data-auto-video]'));
    if (!videos.length) {
      return;
    }

    const reduced = false;
    const inViewMap = new WeakMap();
    const programmaticPause = new WeakSet();
    const manualPause = new WeakSet();

    const pauseProgrammatically = (video) => {
      if (video.paused) {
        return;
      }
      programmaticPause.add(video);
      video.pause();
    };

    const syncVideo = (video) => {
      if (reduced || document.hidden || !inViewMap.get(video) || manualPause.has(video)) {
        pauseProgrammatically(video);
        return;
      }

      if (video.paused) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            // Autoplay bloqué par le navigateur : poster conservé sans erreur
          });
        }
      }
    };

    for (const video of videos) {
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      inViewMap.set(video, false);

      video.addEventListener('pause', () => {
        if (programmaticPause.has(video)) {
          programmaticPause.delete(video);
          return;
        }
        if (!document.hidden && inViewMap.get(video)) {
          manualPause.add(video);
        }
      });

      video.addEventListener('play', () => {
        programmaticPause.delete(video);
        manualPause.delete(video);
      });

      if (reduced) {
        pauseProgrammatically(video);
      }
    }

    if (reduced) {
      return;
    }

    if (typeof window.IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            inViewMap.set(entry.target, entry.isIntersecting);
            syncVideo(entry.target);
          }
        },
        {
          rootMargin: '0px',
          threshold: 0.35
        }
      );

      for (const video of videos) {
        observer.observe(video);
      }
    } else {
      for (const video of videos) {
        inViewMap.set(video, true);
        syncVideo(video);
      }
    }

    document.addEventListener('visibilitychange', () => {
      for (const video of videos) {
        syncVideo(video);
      }
    });
  }

  /* ==========================================================================
     6. Blur reveal mot à mot ([data-reveal="words"])
     ========================================================================== */

  function splitWordsPreservingBreaks(element) {
    const rawText = (element.textContent || '').replace(/\s+/g, ' ').trim();
    if (!rawText) {
      return;
    }

    element.setAttribute('aria-label', rawText);

    const fragment = document.createDocumentFragment();
    const nodes = Array.from(element.childNodes);
    let wordIndex = 0;

    for (const node of nodes) {
      if (node.nodeType === Node.ELEMENT_NODE && node.tagName === 'BR') {
        fragment.appendChild(document.createElement('br'));
        continue;
      }

      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent || '').trim();
        if (!text) {
          continue;
        }

        const words = text.split(/\s+/);
        for (let i = 0; i < words.length; i += 1) {
          const span = document.createElement('span');
          span.className = 'reveal-word';
          span.setAttribute('aria-hidden', 'true');
          span.style.setProperty('--word-index', String(wordIndex));
          span.textContent = words[i];
          fragment.appendChild(span);
          wordIndex += 1;

          if (i < words.length - 1) {
            fragment.appendChild(document.createTextNode(' '));
          }
        }
      }
    }

    element.textContent = '';
    element.appendChild(fragment);
  }

  function initWordReveal() {
    const targets = Array.from(document.querySelectorAll('[data-reveal="words"]'));
    if (!targets.length) {
      return;
    }

    if (prefersReducedMotion() || typeof window.IntersectionObserver !== 'function') {
      for (const target of targets) {
        target.classList.add('is-revealed');
      }
      return;
    }

    for (const target of targets) {
      splitWordsPreservingBreaks(target);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      },
      {
        threshold: 0.15,
        rootMargin: '0px 0px -6% 0px'
      }
    );

    for (const target of targets) {
      observer.observe(target);
    }
  }

  /* ==========================================================================
     7. Reveal médias & stagger offres ([data-reveal-media], [data-reveal-stagger])
     ========================================================================== */

  function initBlockReveals() {
    const targets = Array.from(
      document.querySelectorAll('[data-reveal-media], [data-reveal-stagger]')
    ).filter((el) => !el.classList.contains('is-revealed'));
    if (!targets.length) {
      return;
    }

    if (prefersReducedMotion() || typeof window.IntersectionObserver !== 'function') {
      for (const target of targets) {
        target.classList.add('is-revealed');
      }
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            continue;
          }
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      },
      {
        threshold: 0.12,
        rootMargin: '0px 0px -5% 0px'
      }
    );

    for (const target of targets) {
      observer.observe(target);
    }
  }

  /* ==========================================================================
     8. Parallaxe légère --parallax-y (±12px max, médias visibles uniquement)
     ========================================================================== */

  function initMediaParallax() {
    if (prefersReducedMotion()) {
      return;
    }

    const mediaNodes = Array.from(document.querySelectorAll('[data-parallax-media]'));
    if (!mediaNodes.length) {
      return;
    }

    const MAX_SHIFT = 12;
    const visibleItems = new Set();
    const frameToMedia = new Map();
    let rafId = 0;

    const updateParallax = () => {
      rafId = 0;
      if (document.hidden || !visibleItems.size) {
        return;
      }

      const vh = window.innerHeight || 1;

      for (const media of visibleItems) {
        const frame = media.closest('.media-frame') || media;
        const rect = frame.getBoundingClientRect();
        const centerOffset = rect.top + rect.height * 0.5 - vh * 0.5;
        const span = (vh + rect.height) * 0.5 || 1;
        const normalized = clamp(centerOffset / span, -1, 1);
        const shift = -normalized * MAX_SHIFT;
        media.style.setProperty('--parallax-y', `${shift.toFixed(2)}px`);
      }
    };

    const scheduleUpdate = () => {
      if (rafId || document.hidden || !visibleItems.size) {
        return;
      }
      rafId = window.requestAnimationFrame(updateParallax);
    };

    if (typeof window.IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const media = frameToMedia.get(entry.target);
            if (!media) {
              continue;
            }
            if (entry.isIntersecting) {
              visibleItems.add(media);
            } else {
              visibleItems.delete(media);
            }
          }
          scheduleUpdate();
        },
        {
          rootMargin: '80px 0px',
          threshold: 0
        }
      );

      for (const media of mediaNodes) {
        const frame = media.closest('.media-frame') || media;
        frameToMedia.set(frame, media);
        observer.observe(frame);
      }
    } else {
      for (const media of mediaNodes) {
        visibleItems.add(media);
      }
      scheduleUpdate();
    }

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
  }

  /* ==========================================================================
     9. Dock scroll-spy ([data-section] / [data-dock-link])
     ========================================================================== */

  function initDockSpy() {
    const dockLinks = Array.from(document.querySelectorAll('[data-dock-link]'));
    const sections = Array.from(document.querySelectorAll('[data-section]'));
    if (!dockLinks.length || !sections.length) {
      return;
    }

    const linkMap = new Map();
    for (const link of dockLinks) {
      const key = link.dataset.dockLink;
      if (key) {
        linkMap.set(key, link);
      }
    }

    let activeKey = null;

    const dock = dockLinks[0].closest('.dock');
    let indicator = null;
    if (dock) {
      indicator = document.createElement('span');
      indicator.className = 'dock-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      dock.prepend(indicator);
    }

    const moveIndicator = (linkEl, animate) => {
      if (!indicator || !dock || !linkEl) {
        return;
      }
      const dockRect = dock.getBoundingClientRect();
      const rect = linkEl.getBoundingClientRect();
      if (!animate) {
        indicator.style.transition = 'none';
      }
      indicator.style.width = `${rect.width}px`;
      indicator.style.transform = `translateX(${rect.left - dockRect.left}px)`;
      if (!animate) {
        requestAnimationFrame(() => {
          indicator.style.transition = '';
        });
      }
    };

    const setActive = (key) => {
      if (!key || !linkMap.has(key) || key === activeKey) {
        return;
      }
      activeKey = key;

      moveIndicator(linkMap.get(key), true);

      for (const [linkKey, linkEl] of linkMap.entries()) {
        const isCurrent = linkKey === key;
        linkEl.classList.toggle('is-active', isCurrent);
        if (isCurrent) {
          linkEl.setAttribute('aria-current', 'location');
        } else {
          linkEl.removeAttribute('aria-current');
        }
      }
    };

    const resolveFromScroll = () => {
      if (window.scrollY <= 24) {
        setActive('accueil');
        return;
      }

      const pivotY = window.innerHeight * 0.35;
      let candidate = null;

      for (const section of sections) {
        const key = section.dataset.section;
        if (!key || !linkMap.has(key)) {
          continue;
        }
        const rect = section.getBoundingClientRect();
        if (rect.top <= pivotY) {
          candidate = key;
        }
      }

      if (candidate) {
        setActive(candidate);
      }
    };

    for (const link of dockLinks) {
      link.addEventListener('click', () => {
        const key = link.dataset.dockLink;
        if (key) {
          setActive(key);
        }
      });
    }

    if (typeof window.IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          let matched = false;
          for (const entry of entries) {
            if (!entry.isIntersecting) {
              continue;
            }
            const key = entry.target.dataset.section;
            if (key && linkMap.has(key)) {
              setActive(key);
              matched = true;
            }
          }
          if (!matched) {
            resolveFromScroll();
          }
        },
        {
          rootMargin: '-30% 0px -55% 0px',
          threshold: 0
        }
      );

      for (const section of sections) {
        observer.observe(section);
      }
    }

    let ticking = false;
    window.addEventListener(
      'scroll',
      () => {
        if (ticking) {
          return;
        }
        ticking = true;
        window.requestAnimationFrame(() => {
          ticking = false;
          resolveFromScroll();
        });
      },
      { passive: true }
    );

    resolveFromScroll();
    moveIndicator(linkMap.get(activeKey || 'accueil'), false);
    window.addEventListener('resize', () => {
      moveIndicator(linkMap.get(activeKey || 'accueil'), false);
    }, { passive: true });
  }

  /* ==========================================================================
     10. Dialog offres (#offer-dialog) & deep-links #offre-*
     ========================================================================== */

  function initOfferDialog() {
    const dialog = document.getElementById('offer-dialog');
    if (!dialog) {
      return;
    }

    const triggers = Array.from(document.querySelectorAll('[data-offer-trigger]'));
    const panels = Array.from(document.querySelectorAll('[data-offer-panel]'));
    const closeBtn = dialog.querySelector('[data-dialog-close]');
    if (!panels.length) {
      return;
    }

    const validOffers = new Set(
      panels.map((panel) => panel.dataset.offerPanel).filter(Boolean)
    );
    const DEEP_LINK_PREFIX = '#offre-';

    let lastTrigger = null;
    let openedViaHash = false;
    let pointerDownOnBackdrop = false;

    const getOfferFromHash = (hash) => {
      if (!hash || !hash.startsWith(DEEP_LINK_PREFIX)) {
        return null;
      }
      const key = hash.slice(DEEP_LINK_PREFIX.length);
      return validOffers.has(key) ? key : null;
    };

    const setActivePanel = (key) => {
      for (const panel of panels) {
        const isMatch = panel.dataset.offerPanel === key;
        panel.hidden = !isMatch;

        const title = panel.querySelector('[data-panel-title]');
        if (title) {
          if (isMatch) {
            title.id = 'dialog-title-active';
          } else if (title.id === 'dialog-title-active') {
            title.removeAttribute('id');
          }
        }
      }
    };

    const setExpandedTrigger = (key) => {
      for (const trigger of triggers) {
        const isCurrent = Boolean(key) && trigger.dataset.offerTrigger === key;
        trigger.setAttribute('aria-expanded', String(isCurrent));
      }
    };

    const openOffer = (key, triggerEl, fromHash) => {
      if (!validOffers.has(key)) {
        return;
      }

      lastTrigger = triggerEl || triggers.find((t) => t.dataset.offerTrigger === key) || null;
      openedViaHash = Boolean(fromHash);

      setActivePanel(key);
      setExpandedTrigger(key);
      document.body.classList.add('is-dialog-open');

      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }

      dialog.scrollTop = 0;

      if (lastTrigger) {
        const triggerRect = lastTrigger.getBoundingClientRect();
        const dialogRect = dialog.getBoundingClientRect();
        const originX = triggerRect.left + triggerRect.width / 2 - dialogRect.left;
        const originY = triggerRect.top + triggerRect.height / 2 - dialogRect.top;
        dialog.style.transformOrigin = `${originX}px ${originY}px`;
      }
      if (typeof dialog.animate === 'function') {
        const dialogRect = dialog.getBoundingClientRect();
        let scaleX = 0.55;
        let scaleY = 0.35;
        if (lastTrigger && dialogRect.width > 0 && dialogRect.height > 0) {
          const triggerRect = lastTrigger.getBoundingClientRect();
          scaleX = Math.max(0.18, Math.min(0.7, triggerRect.width / dialogRect.width));
          scaleY = Math.max(0.08, Math.min(0.45, triggerRect.height / dialogRect.height));
        }
        dialog.animate(
          [
            { opacity: 0.4, transform: `scale(${scaleX}, ${scaleY})`, borderRadius: '28px' },
            { opacity: 1, transform: 'scale(1, 1)', borderRadius: '18px' }
          ],
          { duration: 620, easing: 'cubic-bezier(.22,1.3,.36,1)' }
        );
      }
    };

    const cleanupAfterClose = () => {
      document.body.classList.remove('is-dialog-open');
      setExpandedTrigger(null);

      for (const panel of panels) {
        panel.hidden = true;
        const title = panel.querySelector('[data-panel-title]');
        if (title && title.id === 'dialog-title-active') {
          title.removeAttribute('id');
        }
      }

      if (openedViaHash || getOfferFromHash(window.location.hash)) {
        try {
          if (window.history && typeof window.history.replaceState === 'function') {
            window.history.replaceState(
              null,
              '',
              window.location.pathname + window.location.search
            );
          }
        } catch {
          // Ignore en prévisualisation intégrée ou iframe sandboxée
        }
        openedViaHash = false;
      }

      if (lastTrigger && typeof lastTrigger.focus === 'function') {
        lastTrigger.focus({ preventScroll: true });
      }
      lastTrigger = null;
    };

    const closeDialog = () => {
      if (!dialog.open) {
        return;
      }
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
        cleanupAfterClose();
      }
    };

    for (const trigger of triggers) {
      trigger.addEventListener('click', () => {
        const key = trigger.dataset.offerTrigger;
        if (key) {
          openOffer(key, trigger, false);
        }
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', closeDialog);
    }

    dialog.addEventListener('pointerdown', (event) => {
      pointerDownOnBackdrop = event.target === dialog;
    });

    dialog.addEventListener('click', (event) => {
      if (pointerDownOnBackdrop && event.target === dialog) {
        closeDialog();
      }
      pointerDownOnBackdrop = false;
    });

    dialog.addEventListener('close', cleanupAfterClose);

    window.addEventListener('hashchange', () => {
      const offerKey = getOfferFromHash(window.location.hash);
      if (offerKey) {
        openOffer(offerKey, null, true);
      } else if (dialog.open) {
        closeDialog();
      }
    });

    const initialOffer = getOfferFromHash(window.location.hash);
    if (initialOffer) {
      openOffer(initialOffer, null, true);
    }
  }

  /* ==========================================================================
     11. Marquee pause hors écran & onglet masqué (.is-paused)
     ========================================================================== */

  function initMarqueePause() {
    if (prefersReducedMotion()) {
      return;
    }

    const track = document.querySelector('.marquee-track');
    if (!track) {
      return;
    }

    const container = track.closest('.marquee') || track;
    let inView = true;

    const syncPause = () => {
      const shouldPause = document.hidden || !inView;
      track.classList.toggle('is-paused', shouldPause);
    };

    if (typeof window.IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            inView = entry.isIntersecting;
            syncPause();
          }
        },
        {
          rootMargin: '120px 0px',
          threshold: 0
        }
      );
      observer.observe(container);
    }

    document.addEventListener('visibilitychange', syncPause);
  }

  /* ==========================================================================
     12. Impression : ouverture temporaire des accordéons FAQ (.faq-item)
     ========================================================================== */

  function initPrintFaq() {
    const items = Array.from(document.querySelectorAll('.faq-item'));
    if (!items.length) {
      return;
    }

    const openedForPrint = [];

    window.addEventListener('beforeprint', () => {
      openedForPrint.length = 0;
      for (const item of items) {
        if (!item.open) {
          item.open = true;
          openedForPrint.push(item);
        }
      }
    });

    window.addEventListener('afterprint', () => {
      while (openedForPrint.length) {
        const item = openedForPrint.pop();
        if (item) {
          item.open = false;
        }
      }
    });
  }

  /* ==========================================================================
     Exécution
     ========================================================================== */

  initPageState();
  initSmoothAnchors();
  initHeroMedia();
  initRails();
  initAutoVideos();

  // Préchauffage : décode chaque vidéo de carrousel une fois, en arrière-plan,
  // pour qu'elle soit fluide dès sa première apparition (pas seulement au 2e passage).
  (function warmUpRailVideos() {
    const videos = Array.from(document.querySelectorAll('[data-auto-video]'));
    if (!videos.length) {
      return;
    }
    let index = 0;
    const next = () => {
      if (index >= videos.length) {
        return;
      }
      const video = videos[index];
      index += 1;
      if (video.dataset.railClone === 'true' || video.closest('[data-rail-clone="true"]')) {
        next();
        return;
      }
      video.preload = 'auto';
      const done = () => window.setTimeout(next, 60);
      const attempt = video.play();
      if (attempt && typeof attempt.then === 'function') {
        attempt.then(() => {
          window.setTimeout(() => {
            if (!video.closest('.bleed-rail') || video.getBoundingClientRect().bottom < 0 || video.getBoundingClientRect().top > window.innerHeight) {
              video.pause();
              try { video.currentTime = 0; } catch { /* ignore */ }
            }
            done();
          }, 120);
        }).catch(done);
      } else {
        done();
      }
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(next, { timeout: 1500 });
    } else {
      window.setTimeout(next, 600);
    }
  })();
  initWordReveal();
  initBlockReveals();
  initMediaParallax();
  initDockSpy();
  initOfferDialog();
  initMarqueePause();
  initPrintFaq();
})();