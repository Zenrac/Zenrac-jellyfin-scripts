/*
    Detects when a user finishes watching an anime episode or movie and prompts them to rate it
    on AniList and/or MyAnimeList, depending on which accounts are configured.
    Requires the AniSync plugin to be installed and configured.
    MyAnimeList also requires a same-origin reverse proxy on /mal-api/ (MAL sends no CORS headers).
*/

(function () {
  const ANILIST = 'https://graphql.anilist.co';
  const SKIP_KEY = 'anisync-rate-skipped-';
  const DELAY_MS = 3000;
  const ATTEMPTS = 6;
  const MAX_FRIENDS = 3;
  const uid = () => ApiClient.getCurrentUserId();

  const FORMATS = {
    POINT_100: { input: { min: 1, max: 100, step: 1 } },
    POINT_10_DECIMAL: { input: { min: 0.1, max: 10, step: 0.1 } },
    POINT_10: { buttons: Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]) },
    POINT_5: { buttons: Array.from({ length: 5 }, (_, i) => [i + 1, '★'.repeat(i + 1)]) },
    POINT_3: { buttons: [[1, '🙁'], [2, '😐'], [3, '🙂']] }
  };

  const skipped = {
    has: id => {
      try { return !!sessionStorage.getItem(SKIP_KEY + id); } catch { return false; }
    },
    add: id => {
      try { sessionStorage.setItem(SKIP_KEY + id, '1'); } catch {}
    }
  };

  async function getTokens() {
    const cfg = await ApiClient.fetch({
      url: ApiClient.getUrl('AniSync/user/configuration', { user: uid() }),
      type: 'GET',
      dataType: 'json'
    });
    const find = name => (cfg.UserApiAuth || []).find(p => p.Name === name)?.AccessToken;
    return { anilist: find('AniList'), mal: find('Mal') };
  }

  async function gql(query, variables, token) {
    const r = await fetch(ANILIST, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {})
      },
      body: JSON.stringify({ query, variables })
    });
    if (r.status === 429) throw new Error('AniList rate limit, retry later');
    const j = await r.json().catch(() => ({}));
    if (j.errors) throw new Error(j.errors[0].message);
    if (!j.data) throw new Error('AniList error (HTTP ' + r.status + ')');
    return j.data;
  }

  async function malFetch(path, token, options = {}) {
    const r = await fetch(ApiClient.serverAddress() + '/mal-api' + path, {
      ...options,
      headers: {
        Authorization: 'Bearer ' + token,
        'X-Jellyfin-Token': ApiClient.accessToken()
      }
    });
    if (!r.ok) throw new Error('MAL error (HTTP ' + r.status + ')');
    return r.json();
  }

  async function pushAniList(mediaId, value, token) {
    await gql(
      'mutation($m:Int,$s:Float){SaveMediaListEntry(mediaId:$m,score:$s){id}}',
      { m: mediaId, s: value },
      token
    );
  }

  function toMalScore(value, format) {
    if (format === 'POINT_3') return { 1: 4, 2: 6, 3: 9 }[value];
    const factor = { POINT_100: 0.1, POINT_5: 2 }[format] || 1;
    return Math.min(10, Math.max(1, Math.round(value * factor)));
  }

  async function pushMal(malId, score) {
    const { mal } = await getTokens();
    if (!mal) throw new Error('no MAL token');
    await malFetch(`/anime/${malId}/my_list_status`, mal, {
      method: 'PATCH',
      body: new URLSearchParams({ score })
    });
  }

  async function getContext() {
    const tokens = await getTokens();
    if (tokens.anilist) {
      try {
        const v = await gql('query{Viewer{id mediaListOptions{scoreFormat}}}', {}, tokens.anilist);
        return {
          anilist: tokens.anilist,
          mal: tokens.mal,
          userId: v.Viewer.id,
          format: v.Viewer.mediaListOptions.scoreFormat
        };
      } catch (e) {
        if (!tokens.mal) throw e;
        console.warn('[anisync-rate] AniList unavailable, using MAL only', e);
      }
    }
    return tokens.mal ? { mal: tokens.mal, format: 'POINT_10' } : null;
  }

  async function findUnratedAniList(ctx) {
    const d = await gql(
      `query($u:Int){Page(perPage:3){mediaList(userId:$u,type:ANIME,sort:UPDATED_TIME_DESC){
         mediaId status score media{idMal title{romaji english} coverImage{extraLarge large} bannerImage averageScore}}}}`,
      { u: ctx.userId },
      ctx.anilist
    );
    const e = d.Page.mediaList.find(
      x => x.status === 'COMPLETED' && !x.score && !skipped.has('al-' + x.mediaId)
    );
    return e && {
      key: 'al-' + e.mediaId,
      anilistId: e.mediaId,
      malId: e.media.idMal,
      url: 'https://anilist.co/anime/' + e.mediaId,
      name: e.media.title.english || e.media.title.romaji,
      cover: e.media.coverImage?.extraLarge || e.media.coverImage?.large,
      banner: e.media.bannerImage,
      average: e.media.averageScore
    };
  }

  async function findUnratedMal(ctx) {
    const d = await malFetch(
      '/users/@me/animelist?sort=list_updated_at&limit=3&nsfw=true&fields=list_status,alternative_titles,mean',
      ctx.mal
    );
    const e = d.data.find(
      x => x.list_status.status === 'completed' && !x.list_status.score && !skipped.has('mal-' + x.node.id)
    );
    return e && {
      key: 'mal-' + e.node.id,
      malId: e.node.id,
      url: 'https://myanimelist.net/anime/' + e.node.id,
      name: e.node.alternative_titles?.en || e.node.title,
      cover: e.node.main_picture?.large || e.node.main_picture?.medium,
      average: e.node.mean ? e.node.mean * 10 : null
    };
  }

  async function findFriendsScore(ctx, mediaId) {
    try {
      const d = await gql(
        'query($m:Int){Page(perPage:50){mediaList(mediaId:$m,isFollowing:true,type:ANIME,sort:SCORE_DESC){score(format:POINT_100) user{name avatar{medium}}}}}',
        { m: mediaId },
        ctx.anilist
      );
      const list = d.Page.mediaList
        .filter(e => e.score > 0)
        .map(e => ({ name: e.user.name, avatar: e.user.avatar?.medium, score: e.score }));
      return list.length ? list : null;
    } catch {
      return null;
    }
  }

  function injectStyle() {
    if (document.getElementById('anisr-style')) return;
    const st = document.createElement('style');
    st.id = 'anisr-style';
    st.textContent = `
      .anisr-overlay{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.75);backdrop-filter:blur(6px);animation:anisr-fade .2s ease-out;font-family:inherit}
      .anisr-card{position:relative;display:flex;gap:24px;width:min(640px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:24px;border-radius:12px;color:#fff;background:#181818;box-shadow:0 20px 60px rgba(0,0,0,.6);animation:anisr-pop .25s ease-out}
      .anisr-bg{position:absolute;inset:0;border-radius:12px;background-size:cover;background-position:center;opacity:.18;filter:blur(2px);pointer-events:none}
      .anisr-cover{position:relative;flex:0 0 180px;width:180px;aspect-ratio:2/3;object-fit:cover;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.5);background:#262626}
      .anisr-body{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:12px}
      .anisr-link{color:inherit;text-decoration:none}
      .anisr-link:hover{text-decoration:underline}
      .anisr-kicker{margin:0;font-size:.8em;letter-spacing:.08em;text-transform:uppercase;opacity:.7}
      .anisr-title{margin:0;font-size:1.5em;line-height:1.25;font-weight:600}
      .anisr-ask{margin:0;opacity:.85}
      .anisr-meta{display:flex;flex-direction:column;gap:8px;margin-top:4px;padding-top:12px;border-top:1px solid rgba(255,255,255,.12)}
      .anisr-ico{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.12);font-size:.8em}
      .anisr-friends{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:.9em}
      .anisr-friend{display:inline-flex;align-items:center;gap:6px;color:inherit;text-decoration:none;opacity:.85}
      a.anisr-friend:hover{opacity:1;text-decoration:underline}
      .anisr-friend img{width:22px;height:22px;border-radius:50%;object-fit:cover;background:#262626}
      .anisr-row{display:flex;flex-wrap:wrap;gap:8px}
      .anisr-num{width:130px;height:44px;padding:0 12px;font-size:1.4em;font-weight:600;text-align:center;color:#fff;caret-color:var(--theme-primary-color,#00a4dc);background:rgba(255,255,255,.06);border:2px solid rgba(255,255,255,.15);border-radius:12px;outline:none;font-family:inherit;-moz-appearance:textfield;appearance:textfield;transition:border-color .15s,box-shadow .15s,background .15s}
      .anisr-num::-webkit-outer-spin-button,.anisr-num::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
      .anisr-num::placeholder{font-weight:400;color:rgba(255,255,255,.35)}
      .anisr-num:focus{background:rgba(255,255,255,.1);border-color:var(--theme-primary-color,#00a4dc);box-shadow:0 0 0 3px color-mix(in srgb,var(--theme-primary-color,#00a4dc) 30%,transparent)}
      .anisr-opt{min-width:48px;height:48px;padding:0 12px;font-size:1.1em;color:#fff;background:rgba(255,255,255,.08);border:2px solid rgba(255,255,255,.15);border-radius:8px;cursor:pointer;font-family:inherit;transition:background .15s,border-color .15s,transform .1s}
      .anisr-opt:hover,.anisr-opt:focus{background:var(--theme-primary-color,#00a4dc);border-color:var(--theme-primary-color,#00a4dc);outline:none}
      .anisr-opt:active{transform:scale(.95)}
      .anisr-row-fit{flex-wrap:nowrap;gap:4px}
      .anisr-row-fit .anisr-opt{flex:1 1 0;min-width:0;padding:0}
      .anisr-actions{display:flex;gap:12px;align-items:center;margin-top:4px}
      .anisr-ok{height:44px;padding:0 24px;font-size:1em;font-weight:600;color:#fff;background:var(--theme-primary-color,#00a4dc);border:0;border-radius:8px;cursor:pointer;font-family:inherit}
      .anisr-ok:hover{filter:brightness(1.15)}
      .anisr-row .anisr-ok{height:44px;border-radius:12px}
      .anisr-x{position:absolute;top:12px;right:12px;z-index:1;display:flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;font-size:1.6em;line-height:1;color:rgba(255,255,255,.7);background:rgba(255,255,255,.08);border:0;border-radius:50%;cursor:pointer;font-family:inherit;transition:background .15s,color .15s}
      .anisr-x:hover,.anisr-x:focus{color:#fff;background:rgba(255,255,255,.18);outline:none}
      .anisr-actions:empty{display:none}
      .anisr-kicker,.anisr-title{padding-right:28px}
      .anisr-toast{position:fixed;left:16px;right:16px;bottom:32px;z-index:99999;margin:0 auto;width:fit-content;max-width:480px;padding:12px 20px;border-radius:10px;color:#fff;background:#181818;border:1px solid rgba(255,255,255,.15);box-shadow:0 8px 24px rgba(0,0,0,.5);font-family:inherit;animation:anisr-pop .25s ease-out}
      .anisr-toast-err{border-color:#ff7b7b}
      .anisr-err{margin:0;font-size:.9em;color:#ff7b7b}
      .anisr-err:empty{display:none}
      @keyframes anisr-fade{from{opacity:0}to{opacity:1}}
      @keyframes anisr-pop{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}
      @media (max-width:600px){.anisr-card{flex-direction:column;align-items:center;text-align:center}.anisr-cover{flex-basis:auto;width:140px}.anisr-row,.anisr-actions,.anisr-friends{justify-content:center}.anisr-meta{align-items:center}.anisr-kicker,.anisr-title{padding-right:0}}
    `;
    document.head.appendChild(st);
  }

  const AVG_SCALES = { POINT_100: [1, 100], POINT_5: [20, 5] };

  function formatAverage(avg, format) {
    if (!avg) return null;
    const [div, max] = AVG_SCALES[format] || [10, 10];
    const v = avg / div;
    return `${Number.isInteger(v) ? v : v.toFixed(1)}/${max}`;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function showToast(text, isError) {
    injectStyle();
    const t = el('div', 'anisr-toast' + (isError ? ' anisr-toast-err' : ''), text);
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
    setTimeout(() => t.remove(), isError ? 6000 : 3500);
  }

  async function saveScore(item, ctx, value, shown) {
    const jobs = [];
    if (ctx.anilist && item.anilistId) {
      jobs.push(['AniList', pushAniList(item.anilistId, value, ctx.anilist)]);
    }
    if (ctx.mal && item.malId) {
      jobs.push(['MAL', pushMal(item.malId, toMalScore(value, ctx.format))]);
    }

    const results = await Promise.allSettled(jobs.map(j => j[1]));
    const ok = [];
    const failed = [];
    results.forEach((res, i) => {
      const site = jobs[i][0];
      if (res.status === 'fulfilled') {
        ok.push(site);
      } else {
        console.error('[anisync-rate]', site, res.reason);
        failed.push(`${site} (${res.reason.message})`);
      }
    });

    let msg = ok.length ? `${item.name}: rated ${shown} on ${ok.join(' and ')}` : '';
    if (failed.length) msg += `${msg ? '. ' : ''}Could not save on ${failed.join(', ')}`;
    if (ok.length) document.dispatchEvent(new CustomEvent('anisync-rated'));
    showToast(msg, failed.length > 0);
  }

  function showRatingDialog(item, ctx) {
    injectStyle();
    const cfg = FORMATS[ctx.format] || FORMATS.POINT_10;

    const url = item.url;
    const openTitle = item.anilistId ? 'Open on AniList' : 'Open on MyAnimeList';
    const overlay = el('div', 'anisr-overlay');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'anisr-title');
    const card = el('div', 'anisr-card');
    if (item.banner || item.cover) {
      const bg = el('div', 'anisr-bg');
      bg.style.backgroundImage = `url("${encodeURI(item.banner || item.cover)}")`;
      card.appendChild(bg);
    }
    if (item.cover) {
      const img = el('img', 'anisr-cover');
      img.src = item.cover;
      img.alt = '';
      img.onerror = () => img.remove();
      img.style.cursor = 'pointer';
      img.title = openTitle;
      img.onclick = () => window.open(url, '_blank', 'noopener');
      card.appendChild(img);
    }

    const title = el('h2', 'anisr-title');
    title.id = 'anisr-title';
    const link = el('a', 'anisr-link', item.name);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = openTitle;
    title.appendChild(link);

    const body = el('div', 'anisr-body');
    body.append(
      el('p', 'anisr-kicker', 'Finished'),
      title,
      el('p', 'anisr-ask', 'What score do you give it?')
    );
    const meta = el('div', 'anisr-meta');
    const box = el('div', 'anisr-friends');
    const average = formatAverage(item.average, ctx.format);
    if (average) {
      const chip = el('span', 'anisr-friend');
      chip.append(el('span', 'anisr-ico', '★'), 'Community ' + average);
      box.appendChild(chip);
    }
    if (item.friends?.length) {
      item.friends.slice(0, MAX_FRIENDS).forEach(f => {
        const a = el('a', 'anisr-friend');
        a.href = 'https://anilist.co/user/' + encodeURIComponent(f.name);
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        if (f.avatar) {
          const img = el('img');
          img.src = f.avatar;
          img.alt = '';
          img.onerror = () => img.remove();
          a.appendChild(img);
        }
        a.append(`${f.name} ${formatAverage(f.score, ctx.format)}`);
        box.appendChild(a);
      });
      const extra = item.friends.length - MAX_FRIENDS;
      if (extra > 0) box.appendChild(el('span', 'anisr-friend', '+' + extra));
    }
    if (box.childNodes.length) meta.append(box);

    const err = el('p', 'anisr-err');
    const close = () => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
    };
    const later = () => {
      skipped.add(item.key);
      close();
    };
    const submit = (value, shown) => {
      close();
      saveScore(item, ctx, value, shown);
    };
    const onKey = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener('keydown', onKey, true);

    const row = el('div', 'anisr-row');
    const actions = el('div', 'anisr-actions');
    let focusTarget = null;

    if (cfg.buttons) {
      if (cfg.buttons.length > 5) row.classList.add('anisr-row-fit');
      cfg.buttons.forEach(([value, label], idx) => {
        const b = el('button', 'anisr-opt', label);
        b.type = 'button';
        b.onclick = () => submit(value, ctx.format === 'POINT_10' ? `${value}/10` : label);
        if (idx === 0) focusTarget = b;
        row.appendChild(b);
      });
    } else {
      const { min, max, step } = cfg.input;
      const inp = el('input', 'anisr-num');
      Object.assign(inp, { type: 'number', min, max, step, inputMode: 'decimal' });
      inp.placeholder = `${min}–${max}`;
      const ok = el('button', 'anisr-ok', 'Save score');
      ok.type = 'button';
      const validate = () => {
        const v = parseFloat(String(inp.value).replace(',', '.'));
        if (!(v >= min && v <= max)) {
          err.textContent = `Between ${min} and ${max}`;
          inp.focus();
          return;
        }
        submit(v, `${v}/${max}`);
      };
      ok.onclick = validate;
      inp.onkeydown = e => {
        if (e.key === 'Enter') validate();
      };
      row.append(inp, ok);
      focusTarget = inp;
    }

    body.append(row, err, actions);
    if (meta.childNodes.length) body.append(meta);
    card.appendChild(body);
    const x = el('button', 'anisr-x', '×');
    x.type = 'button';
    x.title = 'Later';
    x.setAttribute('aria-label', 'Later');
    x.onclick = later;
    card.appendChild(x);
    overlay.appendChild(card);
    overlay.addEventListener('mousedown', e => {
      if (e.target === overlay) close();
    });
    document.body.appendChild(overlay);
    if (focusTarget) setTimeout(() => focusTarget.focus(), 50);
  }

  let prompting = false;

  async function check(typePromise) {
    if (prompting || document.querySelector('.anisr-overlay')) return;
    prompting = true;
    try {
      if (!(await typePromise)) return;

      const ctx = await getContext();
      if (!ctx) return;
      const findUnrated = ctx.anilist ? findUnratedAniList : findUnratedMal;

      for (let i = 0; i < ATTEMPTS; i++) {
        const item = await findUnrated(ctx);
        if (item) {
          if (item.anilistId) item.friends = await findFriendsScore(ctx, item.anilistId);
          showRatingDialog(item, ctx);
          return;
        }
        if (i < ATTEMPTS - 1) await new Promise(r => setTimeout(r, DELAY_MS));
      }
    } catch (err) {
      console.error('[anisync-rate]', err);
    } finally {
      prompting = false;
    }
  }

  const origStop = ApiClient.reportPlaybackStopped?.bind(ApiClient);
  if (origStop) {
    ApiClient.reportPlaybackStopped = function (...args) {
      const info = args.find(a => a && typeof a === 'object') || {};
      const itemId =
        info.ItemId ||
        info.itemId ||
        info.NowPlayingItem?.Id ||
        info.nowPlayingItem?.Id ||
        args.find(a => typeof a === 'string');
      if (itemId) {
        const typePromise = ApiClient.getItem(uid(), itemId)
          .then(i => i.Type === 'Episode' || i.Type === 'Movie')
          .catch(() => false);
        check(typePromise);
      }
      return origStop(...args);
    };
  } else {
    console.warn('[anisync-rate] reportPlaybackStopped not found');
  }

  const origMark = ApiClient.markPlayed?.bind(ApiClient);
  if (origMark) {
    ApiClient.markPlayed = function (...args) {
      const result = origMark(...args);
      Promise.resolve(result).then(
        () => check(Promise.resolve(true)),
        () => {}
      );
      return result;
    };
  }
})();