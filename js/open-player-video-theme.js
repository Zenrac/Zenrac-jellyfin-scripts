/*
    When playing a video theme song (Settings > Display > Theme videos), adds a button to open the video player in a popup overlay.
*/

(function () {
  if (window.__videoPopupLoaded) return;
  window.__videoPopupLoaded = true;

  if (!document.getElementById('themeVideoControlsFix')) {
    const style = document.createElement('style');
    style.id = 'themeVideoControlsFix';
    style.textContent = `
        video.themeVideo[controls]::-webkit-media-controls,
        video.themeVideo[controls]::-webkit-media-controls-enclosure,
        video.themeVideo[controls]::-webkit-media-controls-panel {
            display: flex !important;
        }
    `;
    document.head.appendChild(style);
  }

  let mainCheckInterval = null;
  let navTimer = null;

  const VIDEO_SELECTOR = '.videoPlayerContainer:not(.themeVideoPlayerContainer)';
  const CHECK_MS = 300;
  const NAV_DELAY_MS = 800;

  function isDetailsPage() {
    return location.hash.startsWith('#/details');
  }

  function showVideoPopup(container) {
    if (!container) return;

    // Clear any existing controls interval from previous popups
    if (container._controlsInterval) {
      clearInterval(container._controlsInterval);
    }

    // Set up controls interval only for this popup
    container._controlsInterval = setInterval(function() {
      container.querySelectorAll('video').forEach(function(v){
        v.controls = true;
        v.classList.add('themeVideo');
      });
    }, 300);

    var styleEl = document.createElement('style');
    styleEl.id = 'videoPopupControlsStyle';
    styleEl.textContent =
      '#videoOverlay video::-webkit-media-controls,' +
      '#videoOverlay video::-webkit-media-controls-enclosure,' +
      '#videoOverlay video::-webkit-media-controls-panel {' +
      '  display: flex !important;' +
      '  opacity: 1 !important;' +
      '  visibility: visible !important;' +
      '}' +
      '#videoOverlay video { pointer-events: auto !important; }';
    document.head.appendChild(styleEl);

    var overlay = document.createElement('div');
    overlay.id = 'videoOverlay';
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      background: 'rgba(0,0,0,0.5)',
      backdropFilter: 'blur(6px)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: '98',
      opacity: '0',
      transition: 'opacity 0.3s',
    });
    document.body.appendChild(overlay);

    var wrapper = document.createElement('div');
    Object.assign(wrapper.style, {
      width: '80%',
      height: '80%',
      borderRadius: '12px',
      boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
      overflow: 'hidden',
      transform: 'scale(0.8)',
      transition: 'transform 0.3s',
      position: 'relative',
      zIndex: '99',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
    });

    var originalParent = container.parentNode;
    var nextSibling = container.nextSibling;
    wrapper.appendChild(container);
    overlay.appendChild(wrapper);

    requestAnimationFrame(function() {
      overlay.style.opacity = '1';
      wrapper.style.transform = 'scale(1)';
    });

    var checkInterval = null;
    var closing = false;

    function closePopup() {
      if (closing) return;
      closing = true;

      overlay.style.opacity = '0';
      wrapper.style.transform = 'scale(0.8)';
      setTimeout(function() {
        if (originalParent) {
          if (nextSibling) originalParent.insertBefore(container, nextSibling);
          else originalParent.appendChild(container);
        }
        overlay.remove();

        // Clear intervals when closing
        if (checkInterval) clearInterval(checkInterval);
        if (container._controlsInterval) {
          clearInterval(container._controlsInterval);
          container._controlsInterval = null;
        }

        container.querySelectorAll('video').forEach(function(v){
          v.classList.remove('themeVideo');
        });
        var s = document.getElementById('videoPopupControlsStyle');
        if (s) s.remove();
      }, 300);
      overlay.removeEventListener('click', overlayClick);
      document.removeEventListener('keydown', escHandler);
    }

    function overlayClick(e) {
      if (e.target === overlay) closePopup();
    }

    function escHandler(e) {
      if (e.key === 'Escape') closePopup();
    }

    overlay.addEventListener('click', overlayClick);
    document.addEventListener('keydown', escHandler);

    checkInterval = setInterval(function() {
      if (!document.querySelector(VIDEO_SELECTOR)) closePopup();
    }, 300);
  }

  function checkAndAddButton() {
    // Not on a detail page or tab hidden: nothing to do.
    if (document.hidden || !isDetailsPage()) return;

    var videoContainer = document.querySelector(VIDEO_SELECTOR);
    if (!videoContainer) return;

    var videoEl = videoContainer.querySelector('video');
    if (!videoEl || !videoEl.src) return;
    if (videoEl.src.startsWith('blob:')) return;

    var containers = document.querySelectorAll('.mainDetailButtons.focuscontainer-x');
    var buttonContainer = Array.from(containers).find(c => c.clientWidth > 0 && c.clientHeight > 0);
    if (!buttonContainer) return;

    var existingBtn = buttonContainer.querySelector('#videoPopupBtn');
    var isHidden = existingBtn ? existingBtn.clientWidth === 0 && existingBtn.clientHeight === 0 : true;
    if (!existingBtn || isHidden) {
      if (existingBtn) existingBtn.remove();
      var popupBtn = document.createElement('button');
      popupBtn.id = 'videoPopupBtn';
      popupBtn.type = 'button';
      popupBtn.className = 'button-flat detailButton emby-button';
      popupBtn.title = 'Open Video Popup';
      popupBtn.innerHTML = '<div class="detailButton-content"><span class="material-icons detailButton-icon open_in_full" aria-hidden="true"></span></div>';
      buttonContainer.appendChild(popupBtn);
      popupBtn.addEventListener('click', function() {
        var c = document.querySelector(VIDEO_SELECTOR);
        if (!c) return;
        if (c.closest('#videoOverlay')) return;
        showVideoPopup(c);
      });
    }
  }

  function startMainCheck() {
    if (mainCheckInterval) return;
    mainCheckInterval = setInterval(checkAndAddButton, CHECK_MS);
  }

  function stopMainCheck() {
    if (mainCheckInterval) {
      clearInterval(mainCheckInterval);
      mainCheckInterval = null;
    }
  }

  // Run only on detail pages.
  function syncMainCheck() {
    if (isDetailsPage()) startMainCheck();
    else stopMainCheck();
  }

  // Debounced: one navigation fires several of the events below.
  const handleNavigation = () => {
    if (!isDetailsPage()) stopMainCheck();

    clearTimeout(navTimer);
    navTimer = setTimeout(function() {
      navTimer = null;
      syncMainCheck();
    }, NAV_DELAY_MS);
  };

  // Start on load
  syncMainCheck();

  const originalPushState = history.pushState;
  history.pushState = function (...args) {
    const result = originalPushState.apply(this, args);
    handleNavigation();
    return result;
  };

  const originalReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const result = originalReplaceState.apply(this, args);
    handleNavigation();
    return result;
  };

  window.addEventListener('hashchange', handleNavigation);
  window.addEventListener('popstate', handleNavigation);
  window.addEventListener('pageshow', handleNavigation);
})();