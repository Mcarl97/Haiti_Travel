import { destinations, photos, aerials, TAGS, haitiOutline, islands, dominicanEdge, cities, commonsUrl, commonsPage, localUrl } from './data.js';
import { nearest, orderRoute, routeKm, makeProjection, boundsOf, haversineKm } from './geo.js';
import { trip } from './trip.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const byId = Object.fromEntries(destinations.map(d => [d.id, d]));
const main = $('#main');

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fmtDays = d => (d < 1 ? 'Half a day' : plural(d, 'day'));
const fmtKm = km => `${Math.round(km)} km`;
const fmtCoord = ({ lat, lng }) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lng).toFixed(2)}°${lng <= 0 ? 'W' : 'E'}`;
const pad2 = n => String(n).padStart(2, '0');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const capital = cities.find(c => c.capital);
const clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Port-au-Prince', hour: '2-digit', minute: '2-digit' });

// ---------- Images ----------

const WIDTHS = [480, 800, 1280, 1920];

function illustration(label) {
    // Drawn stand-in for a place with no free photo yet: a row of colonial facades by the sea.
    const houses = [
        [0, 70, '#e4572e'], [70, 60, '#f2c14e'], [130, 80, '#1c7c7d'], [210, 64, '#f4a259'], [274, 76, '#5b8e7d'], [350, 70, '#e4572e']
    ].map(([x, w, c], i) => `
        <rect x="${x}" y="${70 - (i % 2) * 14}" width="${w}" height="${110 + (i % 2) * 14}" fill="${c}"/>
        <rect x="${x}" y="${92 - (i % 2) * 14}" width="${w}" height="6" fill="#0d3b3f" opacity=".55"/>
        ${[0.2, 0.55].map(f => `<rect x="${x + w * f}" y="${108 - (i % 2) * 14}" width="${w * 0.22}" height="34" fill="#0d3b3f" opacity=".35" rx="2"/>`).join('')}`).join('');
    return `<svg class="illus" viewBox="0 0 420 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(label)}: illustration">
        <rect width="420" height="240" fill="#bfe3e0"/>
        <circle cx="340" cy="54" r="26" fill="#f2c14e"/>
        ${houses}
        <rect y="190" width="420" height="50" fill="#1c7c7d"/>
        <path d="M0 200 Q30 194 60 200 T120 200 T180 200 T240 200 T300 200 T360 200 T420 200" fill="none" stroke="#bfe3e0" stroke-width="2" opacity=".6"/>
    </svg>`;
}

// Largest available copy up to `width` (local photos are saved at fixed widths).
function photoUrl(p, width) {
    if (!p.local) return commonsUrl(p.file, width);
    const w = p.widths.filter(x => x <= width).pop() || p.widths[0];
    return localUrl(p.local, w);
}

function picture(key, label, sizes = '100vw', { eager = false, cls = '' } = {}) {
    const p = key && photos[key];
    if (!p) return illustration(label);
    const srcset = p.local
        ? p.widths.map(w => `${localUrl(p.local, w)} ${w}w`).join(', ')
        : WIDTHS.map(w => `${commonsUrl(p.file, w)} ${w}w`).join(', ');
    return `<img${cls ? ` class="${cls}"` : ''} src="${photoUrl(p, 1280)}" srcset="${srcset}" sizes="${sizes}" alt="${esc(p.caption)}"
        ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" data-label="${esc(label)}">`;
}

function swapBrokenImages(root = document) {
    $$('img[data-label]', root).forEach(img => {
        const swap = () => img.replaceWith(document.createRange().createContextualFragment(illustration(img.dataset.label)));
        if (img.complete && img.naturalWidth === 0 && img.src) swap();
        else img.addEventListener('error', swap, { once: true });
    });
}

// ---------- Map ----------

const mapBounds = boundsOf([...haitiOutline, ...islands.tortuga, ...dominicanEdge]);

function renderMap({ places, active = null, route = null, width = 640 }) {
    const { project, height } = makeProjection(mapBounds, width, 18);
    const poly = pts => pts.map(project).map(p => p.join(',')).join(' ');
    const routePts = route && route.length > 1 ? route.map(d => project([d.coords.lng, d.coords.lat]).join(',')).join(' ') : '';
    const routeLine = routePts
        ? `<polyline class="map-route-glow" points="${routePts}"/><polyline class="map-route" points="${routePts}"/>`
        : '';
    // Graticule every half degree, labelled on whole degrees.
    const grat = [];
    for (let lat = Math.ceil(mapBounds.minLat * 2) / 2; lat <= mapBounds.maxLat; lat += 0.5) {
        const [x1, y] = project([mapBounds.minLng, lat]); const [x2] = project([mapBounds.maxLng, lat]);
        grat.push(`<line class="grat" x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/>`);
        if (Number.isInteger(lat)) grat.push(`<text class="grat-label" x="${x1 + 2}" y="${y - 4}">${lat}°N</text>`);
    }
    for (let lng = Math.ceil(mapBounds.minLng * 2) / 2; lng <= mapBounds.maxLng; lng += 0.5) {
        const [x, y1] = project([lng, mapBounds.maxLat]); const [, y2] = project([lng, mapBounds.minLat]);
        grat.push(`<line class="grat" x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/>`);
        if (Number.isInteger(lng)) grat.push(`<text class="grat-label" x="${x + 3}" y="${y1 + 11}">${Math.abs(lng)}°W</text>`);
    }
    const pins = places.map((d, i) => {
        const [x, y] = project([d.coords.lng, d.coords.lat]);
        const label = route ? String(i + 1) : '';
        return `<a href="/destinations/${d.id}" data-link class="pin${d.id === active ? ' is-active' : ''}" data-id="${d.id}"
                aria-label="${esc(d.name)}, ${esc(d.region)}">
            <circle cx="${x}" cy="${y}" r="${route ? 11 : 7}" class="pin-pulse"/>
            <circle cx="${x}" cy="${y}" r="${route ? 11 : 7}" class="pin-dot"/>
            ${label ? `<text x="${x}" y="${y + 3.5}" class="pin-num">${label}</text>` : `<circle cx="${x}" cy="${y}" r="2.4" class="pin-core"/>`}
            <g class="pin-label"><rect x="${x + 13}" y="${y - 13}" width="${d.name.length * 6.6 + 18}" height="26" rx="13"/>
            <text x="${x + 22}" y="${y + 4}">${esc(d.name)}</text></g>
        </a>`;
    }).join('');
    const cityMarks = cities.map(c => {
        const [x, y] = project([c.coords.lng, c.coords.lat]);
        return `<g class="city" aria-hidden="true"><rect x="${x - 4}" y="${y - 4}" width="8" height="8" transform="rotate(45 ${x} ${y})"/>
            <text x="${x - 9}" y="${y - 6}" text-anchor="end">${esc(c.name)}</text></g>`;
    }).join('');
    const [drX, drY] = project([-71.42, 18.95]);
    return `<svg class="map" viewBox="0 0 ${width} ${height}" role="group" aria-label="Map of Haiti">
        <g aria-hidden="true">${grat.join('')}</g>
        <polygon class="neighbor" points="${poly(dominicanEdge)}"/>
        <text class="neighbor-label" x="${drX}" y="${drY}" transform="rotate(-90 ${drX} ${drY})">Dominican Republic</text>
        <polygon class="land shadow" points="${poly(haitiOutline)}" transform="translate(3 4)"/>
        <polygon class="land" points="${poly(haitiOutline)}"/>
        <polygon class="land" points="${poly(islands.gonave)}"/>
        <polygon class="land" points="${poly(islands.tortuga)}"/>
        <text class="sea-label" x="${width * 0.08}" y="${height * 0.14}">Atlantic Ocean</text>
        <text class="sea-label" x="${width * 0.42}" y="${height * 0.96}">Caribbean Sea</text>
        ${cityMarks}${routeLine}${pins}
    </svg>`;
}

// ---------- Shared pieces ----------

function tripButton(d, { compact = false } = {}) {
    const on = trip.has(d.id);
    return `<button class="trip-btn${on ? ' is-on' : ''}${compact ? ' compact' : ''}" data-trip="${d.id}" aria-pressed="${on}">
        ${icon(on ? 'check' : 'plus')}<span>${on ? 'In your trip' : 'Add to trip'}</span></button>`;
}

function card(d) {
    return `<article class="card lit" data-id="${d.id}">
        <a href="/destinations/${d.id}" data-link class="card-media" tabindex="-1" aria-hidden="true">${picture(d.image, d.name, '(max-width: 700px) 100vw, 360px')}<span class="media-hud">${fmtCoord(d.coords)}</span></a>
        <div class="card-body">
            <p class="eyebrow">${icon('pin')}${esc(d.region)} · ${d.tags.map(esc).join(', ')}</p>
            <h3><a href="/destinations/${d.id}" data-link>${esc(d.name)}</a></h3>
            <p>${esc(d.summary)}</p>
            <div class="card-foot">
                <span class="time">${icon('clock')}${esc(fmtDays(d.days))}</span>
                ${tripButton(d, { compact: true })}
            </div>
        </div>
    </article>`;
}

function setMeta(title, description) {
    document.title = title ? `${title} | Haiti Travel` : 'Haiti Travel: the Citadelle, Jacmel, Bassin Bleu and more';
    $('meta[name="description"]').setAttribute('content', description);
}

// ---------- Views ----------

function filterPlaces(q, tag) {
    const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return destinations.filter(d => {
        if (tag && !d.tags.includes(tag)) return false;
        const hay = [d.name, d.region, d.summary, ...d.tags, ...d.highlights].join(' ').toLowerCase()
            .normalize('NFD').replace(/[̀-ͯ]/g, '');
        return words.every(w => hay.includes(w.normalize('NFD').replace(/[̀-ͯ]/g, '')));
    });
}

const HERO_REEL = ['skySunsetBay', 'skySandbar', 'skyBlueBay', 'skyCliffs', 'skyIslet'];

function homeView(params) {
    setMeta('', 'A travel guide to ten places in Haiti, with an interactive map, a trip planner and practical advice.');
    const q = params.get('q') || '';
    const tag = TAGS.includes(params.get('tag')) ? params.get('tag') : '';
    const regions = new Set(destinations.map(d => d.region)).size;
    const names = destinations.map(d => `<span>${esc(d.name)}</span>`).join('');
    return `
    <section class="hero">
        <div class="wrap hero-grid">
            <div class="hero-copy">
                <p class="hud-tag"><span class="live-dot"></span>Live · Port-au-Prince <b data-clock>--:--</b> · ${fmtCoord(capital.coords)}</p>
                <h1>Haiti, <span class="grad">beyond time.</span></h1>
                <p class="lead">Fortresses on mountaintops, blue pools in the forest, islands in a turquoise sea. Ten places worth the journey, mapped and ready to plan.</p>
                <form class="cmd" role="search" data-search>
                    <label class="sr" for="heroQ">Search destinations</label>
                    ${icon('search')}
                    <input id="heroQ" name="q" type="search" placeholder="Search “history”, “beach”, “Jacmel”" value="${esc(q)}" autocomplete="off">
                    <span class="kbd" aria-hidden="true">/</span>
                    <button type="submit">Search</button>
                </form>
                <dl class="hero-stats">
                    <div><dt>Destinations</dt><dd>${destinations.length}</dd></div>
                    <div><dt>Regions</dt><dd>${regions}</dd></div>
                    <div><dt>Free since</dt><dd>1804</dd></div>
                    <div><dt>Highest peak</dt><dd>2,680 m</dd></div>
                </dl>
            </div>
            <div class="stage" aria-hidden="true">
                <div class="portal portal-side left">${picture('skyRice', '', '30vw')}</div>
                <div class="portal portal-side right">${picture('skyWaterfall', '', '30vw')}</div>
                <div class="portal portal-main">
                    ${HERO_REEL.map((k, i) => picture(k, '', '(max-width: 980px) 90vw, 40vw', { eager: i === 0, cls: i === 0 ? 'is-on' : '' })).join('')}
                    <div class="scan"></div>
                    <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
                    <div class="portal-top"><span>Haiti · from above</span><span>REC ●</span></div>
                    <div class="portal-hud">
                        <div>Frame <span id="reelNum">01</span> / ${pad2(HERO_REEL.length)}<b id="reelCap">${esc(photos[HERO_REEL[0]].caption)}</b></div>
                        <div class="bars">${HERO_REEL.map((_, i) => `<i${i ? '' : ' class="is-on"'}></i>`).join('')}</div>
                    </div>
                </div>
            </div>
        </div>
        <div class="ticker" aria-hidden="true"><div class="ticker-track">${names}${names}</div></div>
    </section>

    <aside class="advisory wrap" aria-label="Travel advisory">
        ${icon('alert')}
        <p><strong>Plan carefully.</strong> Conditions in Haiti change quickly. Check your government's latest travel advisory before you book. <a href="/about#before-you-go" data-link>What to know</a></p>
    </aside>

    <section class="explore section wrap" id="explore" aria-labelledby="exploreTitle">
        <div class="section-head" data-reveal>
            <div>
                <p class="idx">01 · Explore</p>
                <h2 id="exploreTitle">The living map</h2>
            </div>
            <div class="filters" role="group" aria-label="Filter by theme">
                <button class="chip${tag ? '' : ' is-on'}" data-tag="" aria-pressed="${!tag}">All</button>
                ${TAGS.map(t => `<button class="chip${t === tag ? ' is-on' : ''}" data-tag="${t}" aria-pressed="${t === tag}">${t}</button>`).join('')}
            </div>
        </div>
        <div class="explore-grid">
            <div class="map-panel lit" id="mapPanel"></div>
            <div>
                <p class="results" id="results" aria-live="polite"></p>
                <div class="cards" id="cards"></div>
            </div>
        </div>
    </section>

    <section class="section wrap" aria-labelledby="aboveTitle">
        <div class="section-head" data-reveal>
            <div>
                <p class="idx">02 · From above</p>
                <h2 id="aboveTitle">Haiti, from the sky</h2>
            </div>
            <p>Bays, reefs, rice fields and rivers, photographed by <a href="https://www.instagram.com/jeanoscar.a/">JOA (@jeanoscar.a)</a>. Select any photo to see it full size.</p>
        </div>
        <div class="mosaic" data-reveal>
            ${aerials.map((k, i) => `<button class="tile" data-lightbox="aerial" data-index="${i}" aria-label="Open photo: ${esc(photos[k].caption)}">
                ${picture(k, '', '(max-width: 640px) 50vw, 300px')}
                <span class="tile-cap"><span>${pad2(i + 1)}</span>${esc(photos[k].caption)}</span>
            </button>`).join('')}
        </div>
    </section>

    <section class="band wrap" aria-labelledby="planTitle">
        <div class="band-panel lit" data-reveal>
            <div>
                <p class="idx">03 · Plan</p>
                <h2 id="planTitle">Build your route</h2>
                <p>Add places as you browse. Your trip saves in this browser, finds the shortest order and gives you a link to share.</p>
                <a class="btn" href="/trip" data-link>Open my trip ${icon('arrow')}</a>
            </div>
            <svg class="band-art" viewBox="0 0 360 200" aria-hidden="true">
                <defs><linearGradient id="bandGrad" x1="0" x2="1"><stop offset="0" stop-color="#5ef2d6"/><stop offset="1" stop-color="#4f8cff"/></linearGradient></defs>
                <path d="M40 40 C 140 40, 120 110, 200 110 S 300 160, 320 165"/>
                <circle cx="40" cy="40" r="7"/><circle cx="200" cy="110" r="7"/><circle class="end" cx="320" cy="165" r="7"/>
                <text x="56" y="44">01 CITADELLE</text><text x="214" y="104">02 PORT-AU-PRINCE</text><text x="226" y="190">03 JACMEL</text>
            </svg>
        </div>
    </section>`;
}

function updateExplore(params) {
    const q = params.get('q') || '';
    const tag = TAGS.includes(params.get('tag')) ? params.get('tag') : '';
    const list = filterPlaces(q, tag);
    const cards = $('#cards');
    if (!cards) return;
    cards.innerHTML = list.length
        ? list.map(card).join('')
        : `<div class="empty"><p>No places match “${esc(q)}”${tag ? ` in ${esc(tag)}` : ''}.</p><button class="link-btn" data-clear>Clear filters</button></div>`;
    $('#mapPanel').innerHTML = `<div class="map-hud"><span>Live map · <b>${pad2(list.length)}</b> places</span><span>${fmtCoord(capital.coords)}</span></div>${renderMap({ places: list })}`;
    $('#results').textContent = `${plural(list.length, 'place')}${tag ? ` · ${tag}` : ''}${q ? ` · “${q}”` : ''}`;
    $$('.chip').forEach(c => {
        const on = c.dataset.tag === tag;
        c.classList.toggle('is-on', on);
        c.setAttribute('aria-pressed', on);
    });
    swapBrokenImages(cards);
}

function destinationView(id) {
    const d = byId[id];
    if (!d) return notFoundView();
    setMeta(d.name, d.summary);
    const near = nearest(d, destinations, 3);
    const fromCapital = haversineKm(d.coords, capital.coords);
    const gallery = d.gallery.map((key, i) => `
        <button class="thumb" data-lightbox="${d.id}" data-index="${i}" aria-label="Open photo: ${esc(photos[key].caption)}">
            ${picture(key, d.name, '(max-width: 700px) 50vw, 240px')}
        </button>`).join('');
    return `
    <article class="detail">
        <div class="detail-hero">
            ${d.gallery.length ? `<button class="detail-media" data-lightbox="${d.id}" data-index="0" aria-label="Open photos of ${esc(d.name)}">` : '<div class="detail-media">'}
                ${picture(d.image, d.name, '100vw', { eager: true })}
            ${d.gallery.length ? '</button>' : '</div>'}
            <div class="detail-overlay wrap">
                <nav class="crumbs" aria-label="Breadcrumb"><a href="/#explore" data-link>${icon('back')}All places</a></nav>
                <div class="detail-title">
                    <p class="eyebrow">${icon('pin')}${esc(d.region)} · ${d.tags.map(esc).join(', ')}</p>
                    <h1 tabindex="-1">${esc(d.name)}</h1>
                    <p class="lead">${esc(d.title)}.</p>
                    <div class="hud-row">
                        <span class="hud-chip">${fmtCoord(d.coords)}</span>
                        <span class="hud-chip"><b>${fmtKm(fromCapital)}</b> from Port-au-Prince</span>
                        <span class="hud-chip"><b>${esc(fmtDays(d.days))}</b> to visit</span>
                    </div>
                </div>
            </div>
        </div>
        <div class="wrap detail-grid">
            <div class="detail-main">
                ${d.body.map(p => `<p>${esc(p)}</p>`).join('')}
                <h2>Highlights</h2>
                <ul class="ticks">${d.highlights.map(h => `<li>${icon('check')}${esc(h)}</li>`).join('')}</ul>
                ${gallery ? `<h2>Photos</h2><div class="gallery">${gallery}</div>` : ''}
                <h2>Nearby</h2>
                <ul class="nearby">${near.map(({ place, km }) => `
                    <li><a href="/destinations/${place.id}" data-link><span>${esc(place.name)}</span><span class="km">${fmtKm(km)} away</span></a></li>`).join('')}
                </ul>
                <p class="note">Distances are straight-line. Roads in Haiti are slower than they look.</p>
            </div>
            <aside class="facts lit" aria-label="Plan your visit">
                <h2>Plan your visit</h2>
                <dl>
                    <dt>${icon('clock')}Time needed</dt><dd>${esc(d.facts.time)}</dd>
                    <dt>${icon('pin')}Getting there</dt><dd>${esc(d.facts.gettingThere)}</dd>
                    <dt>${icon('check')}Best for</dt><dd>${esc(d.facts.bestFor)}</dd>
                </dl>
                ${tripButton(d)}
                <div class="mini-map">${renderMap({ places: [d], active: d.id, width: 320 })}</div>
            </aside>
        </div>
    </article>`;
}

function tripView(params) {
    setMeta('My trip', 'Your Haiti itinerary: stops, days and distances, with a link to share.');
    const shared = (params.get('stops') || '').split(',').filter(id => byId[id]);
    const mine = trip.ids().filter(id => byId[id]);
    const sharedBanner = shared.length && shared.join() !== mine.join() ? `
        <div class="shared">
            <p><strong>Someone shared a trip with you:</strong> ${shared.map(id => esc(byId[id].name)).join(', ')}.</p>
            <button class="btn" data-load-shared="${shared.join(',')}">Use this trip</button>
        </div>` : '';
    const stops = mine.map(id => byId[id]);
    const days = stops.reduce((n, d) => n + d.days, 0);

    if (!stops.length) {
        return `<section class="wrap page">
            <h1 tabindex="-1">My trip</h1>${sharedBanner}
            <div class="empty big">
                <p>Your trip is empty. Add places from the map and they'll show up here, in order, with days and distances.</p>
                <a class="btn" href="/#explore" data-link>Explore places ${icon('arrow')}</a>
            </div></section>`;
    }

    return `<section class="wrap page">
        <h1 tabindex="-1">My trip</h1>${sharedBanner}
        <div class="trip-grid">
            <div>
                <div class="trip-stats">
                    <div><b>${stops.length}</b><span>${stops.length === 1 ? 'stop' : 'stops'}</span></div>
                    <div><b>${days % 1 ? days.toFixed(1) : days}</b><span>${days === 1 ? 'day' : 'days'}, roughly</span></div>
                    <div><b>${fmtKm(routeKm(stops))}</b><span>straight-line route</span></div>
                </div>
                <ol class="stops">${stops.map((d, i) => `
                    <li class="stop">
                        <span class="stop-num">${i + 1}</span>
                        <div class="stop-body">
                            <a href="/destinations/${d.id}" data-link>${esc(d.name)}</a>
                            <span>${esc(d.region)} · ${esc(fmtDays(d.days))}${i ? ` · ${fmtKm(routeKm([stops[i - 1], d]))} from ${esc(stops[i - 1].name)}` : ''}</span>
                        </div>
                        <div class="stop-actions">
                            <button class="icon-btn" data-move="${d.id}" data-step="-1" aria-label="Move ${esc(d.name)} up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
                            <button class="icon-btn" data-move="${d.id}" data-step="1" aria-label="Move ${esc(d.name)} down" ${i === stops.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
                            <button class="icon-btn" data-trip="${d.id}" aria-label="Remove ${esc(d.name)}">${icon('close')}</button>
                        </div>
                    </li>`).join('')}
                </ol>
                <div class="trip-actions">
                    <button class="btn" data-optimize ${stops.length < 3 ? 'disabled' : ''}>${icon('route')}Shortest order</button>
                    <button class="btn ghost" data-share>${icon('link')}Copy share link</button>
                    <button class="link-btn" data-clear-trip>Clear trip</button>
                </div>
                <p class="note">“Shortest order” keeps your first stop and visits the nearest place next each time.</p>
            </div>
            <div class="map-panel">${renderMap({ places: stops, route: stops })}</div>
        </div>
    </section>`;
}

function aboutView() {
    setMeta('Before you go', 'Practical information for planning a trip to Haiti.');
    return `<section class="wrap page prose">
        <h1 tabindex="-1">Before you go</h1>
        <p class="lead">Haiti rewards travelers who plan ahead. Here is what to know first.</p>
        <h2 id="before-you-go">Safety comes first</h2>
        <p>Conditions in Haiti can change quickly, and some governments advise against all travel there. Read your government's current advisory before you book, travel with trusted local contacts, and keep your plans flexible.</p>
        <p><a href="https://travel.state.gov/content/travel/en/traveladvisories/traveladvisories.html">U.S. State Department travel advisories</a></p>
        <h2>Quick facts</h2>
        <dl class="facts-list">
            <dt>Capital</dt><dd>Port-au-Prince</dd>
            <dt>Languages</dt><dd>Haitian Creole and French</dd>
            <dt>Currency</dt><dd>Haitian gourde (HTG)</dd>
            <dt>Climate</dt><dd>Tropical, with cooler air in the mountains</dd>
            <dt>Highest point</dt><dd>Pic la Selle, 2,680 m</dd>
            <dt>Independence</dt><dd>1 January 1804, the first free Black republic</dd>
        </dl>
        <h2>A few tips</h2>
        <ul class="ticks">
            <li>${icon('check')}Learn a few words of Kreyòl: <em>bonjou</em> (good morning), <em>mèsi</em> (thank you).</li>
            <li>${icon('check')}Roads through the mountains are slow, so plan fewer stops per day than the map suggests.</li>
            <li>${icon('check')}Local guides make sites like the Citadelle and Bassin Bleu easier and safer to visit.</li>
        </ul>
    </section>`;
}

function creditsView() {
    setMeta('Photo credits', 'Credits and licenses for the photos used on Haiti Travel.');
    const all = Object.values(photos);
    const commons = all.filter(p => !p.local);
    const local = all.filter(p => p.local);
    return `<section class="wrap page">
        <h1 tabindex="-1">Photo credits</h1>
        <h2>Wikimedia Commons</h2>
        <p class="lead">These photos come from Wikimedia Commons and keep their original licenses.</p>
        <div class="table-wrap"><table class="credits">
            <thead><tr><th>Photo</th><th>Author</th><th>License</th></tr></thead>
            <tbody>${commons.map(p => `<tr>
                <td><a href="${commonsPage(p.file)}">${esc(p.caption)}</a></td>
                <td>${esc(p.author || 'See file page')}</td>
                <td>${esc(p.license || 'See file page')}</td></tr>`).join('')}
            </tbody></table></div>
        <h2>Aerial photography</h2>
        <p>The aerial photos are by <a href="https://www.instagram.com/jeanoscar.a/">JOA (@jeanoscar.a)</a> on Instagram.</p>
        <ul class="ticks">${local.filter(p => p.authorUrl).map(p => `<li>${icon('check')}${esc(p.caption)}</li>`).join('')}</ul>
        <h2>Shared photos</h2>
        <p>These photos were shared with Haiti Travel and their original photographers are not known.
        If one of them is yours, get in touch through <a href="https://carlmesidor.com">carlmesidor.com</a>
        and it will be credited the way you want, or removed.</p>
        <ul class="ticks">${local.filter(p => !p.authorUrl).map(p => `<li>${icon('check')}${esc(p.caption)}</li>`).join('')}</ul>
    </section>`;
}

function notFoundView() {
    setMeta('Page not found', 'This page does not exist.');
    return `<section class="wrap page">
        <h1 tabindex="-1">Page not found</h1>
        <p class="lead">That page doesn't exist, but the rest of Haiti does.</p>
        <a class="btn" href="/" data-link>Back to the map ${icon('arrow')}</a>
    </section>`;
}

// ---------- Router ----------

function route({ focus = true } = {}) {
    const path = location.pathname.replace(/\/+$/, '') || '/';
    const params = new URLSearchParams(location.search);
    const parts = path.split('/').filter(Boolean);
    let html;
    if (path === '/') html = homeView(params);
    else if (parts[0] === 'destinations' && parts.length === 2) html = destinationView(parts[1]);
    else if (path === '/trip') html = tripView(params);
    else if (path === '/about') html = aboutView();
    else if (path === '/credits') html = creditsView();
    else html = notFoundView();

    stopReel();
    main.innerHTML = html;
    document.body.dataset.view = path === '/' ? 'home' : parts[0];
    if (path === '/') { updateExplore(params); startReel(); }
    swapBrokenImages(main);
    tickClock();
    observeReveals();

    if (location.hash) {
        requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    } else if (focus) {
        window.scrollTo(0, 0);
        const h1 = $('h1', main);
        if (h1 && path !== '/') h1.focus({ preventScroll: true });
    }
}

function navigate(url, { replace = false } = {}) {
    const next = new URL(url, location.origin);
    if (next.origin !== location.origin) return (location.href = url);
    const samePage = next.pathname === location.pathname;
    history[replace ? 'replaceState' : 'pushState']({}, '', next.pathname + next.search + next.hash);
    if (samePage && next.pathname === '/' && !replace) {
        updateExplore(new URLSearchParams(next.search));
        if (next.hash) document.getElementById(next.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
        else window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }
    route();
}

function setParam(key, value) {
    const params = new URLSearchParams(location.search);
    value ? params.set(key, value) : params.delete(key);
    const qs = params.toString();
    history.replaceState({}, '', `/${qs ? `?${qs}` : ''}${location.hash}`);
    updateExplore(params);
}

// ---------- Lightbox ----------

const lb = { el: $('#lightbox'), keys: [], i: 0 };

function showPhoto() {
    const p = photos[lb.keys[lb.i]];
    $('#lbImg').src = photoUrl(p, 1920);
    $('#lbImg').alt = p.caption;
    const who = esc(p.author || (p.local ? 'Photographer unknown' : 'Wikimedia Commons'));
    $('#lbCaption').innerHTML = `${esc(p.caption)} <span>· ${p.authorUrl ? `<a href="${p.authorUrl}">${who}</a>` : who}${p.license ? `, ${esc(p.license)}` : ''} · ${lb.i + 1} of ${lb.keys.length}</span>`;
    $$('.lb-prev, .lb-next', lb.el).forEach(b => { b.hidden = lb.keys.length < 2; });
}

function openLightbox(id, index) {
    lb.keys = id === 'aerial' ? aerials : byId[id]?.gallery || [];
    if (!lb.keys.length) return;
    lb.i = index;
    showPhoto();
    lb.el.showModal();
}

lb.el.addEventListener('click', e => {
    const action = e.target.closest('[data-lb]')?.dataset.lb;
    if (action === 'close' || e.target === lb.el) lb.el.close();
    if (action === 'prev') { lb.i = (lb.i - 1 + lb.keys.length) % lb.keys.length; showPhoto(); }
    if (action === 'next') { lb.i = (lb.i + 1) % lb.keys.length; showPhoto(); }
});
lb.el.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') $('.lb-prev', lb.el).click();
    if (e.key === 'ArrowRight') $('.lb-next', lb.el).click();
});

// ---------- Toast ----------

let toastTimer;
function toast(message) {
    const el = $('#toast');
    el.textContent = message;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 2600);
}

// ---------- Events ----------

document.addEventListener('click', async e => {
    const link = e.target.closest('a[data-link]');
    if (link && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
        e.preventDefault();
        return navigate(link.getAttribute('href'));
    }

    const t = e.target.closest('button');
    if (!t) return;

    if (t.dataset.trip) {
        const d = byId[t.dataset.trip];
        trip.toggle(d.id);
        toast(trip.has(d.id) ? `${d.name} added to your trip` : `${d.name} removed from your trip`);
    } else if (t.dataset.tag !== undefined && t.classList.contains('chip')) {
        setParam('tag', t.dataset.tag);
    } else if ('clear' in t.dataset) {
        history.replaceState({}, '', '/#explore');
        const input = $('#heroQ');
        if (input) input.value = '';
        updateExplore(new URLSearchParams());
    } else if (t.dataset.move) {
        trip.move(t.dataset.move, Number(t.dataset.step));
    } else if ('optimize' in t.dataset) {
        trip.set(orderRoute(trip.ids().map(id => byId[id]).filter(Boolean)).map(d => d.id));
        toast('Stops reordered by distance');
    } else if ('share' in t.dataset) {
        try {
            await navigator.clipboard.writeText(trip.shareUrl());
            toast('Share link copied');
        } catch {
            window.prompt('Copy this link to share your trip:', trip.shareUrl());
        }
    } else if ('clearTrip' in t.dataset) {
        trip.clear();
        toast('Trip cleared');
    } else if (t.dataset.loadShared) {
        trip.set(t.dataset.loadShared.split(','));
        history.replaceState({}, '', '/trip');
        toast('Shared trip loaded');
    } else if (t.dataset.lightbox) {
        openLightbox(t.dataset.lightbox, Number(t.dataset.index));
    }
});

document.addEventListener('submit', e => {
    if (!e.target.matches('[data-search]')) return;
    e.preventDefault();
    setParam('q', new FormData(e.target).get('q').trim());
    $('#explore').scrollIntoView({ behavior: 'smooth' });
});

document.addEventListener('input', e => {
    if (e.target.id === 'heroQ') setParam('q', e.target.value.trim());
});

// Link the map and the cards: hovering one highlights the other.
['pointerover', 'focusin'].forEach(type => document.addEventListener(type, e => {
    const el = e.target.closest?.('.card[data-id], .pin[data-id]');
    $$('.is-hover').forEach(x => x.classList.remove('is-hover'));
    if (!el) return;
    $$(`[data-id="${el.dataset.id}"]`).forEach(x => x.classList.add('is-hover'));
}));

trip.onChange(ids => {
    $('#tripCount').textContent = ids.length;
    $$('[data-trip]').forEach(b => {
        if (!b.classList.contains('trip-btn')) return;
        const on = ids.includes(b.dataset.trip);
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on);
        b.innerHTML = `${icon(on ? 'check' : 'plus')}<span>${on ? 'In your trip' : 'Add to trip'}</span>`;
    });
    if (location.pathname === '/trip') route({ focus: false });
});

window.addEventListener('popstate', () => route());
window.addEventListener('scroll', () => $('#siteHeader').classList.toggle('is-solid', window.scrollY > 40), { passive: true });

// ---------- Live touches: clock, hero reel, reveals, cursor light ----------

function tickClock() {
    const t = clockFmt.format(new Date());
    $$('[data-clock]').forEach(el => { el.textContent = t; });
}

let reelTimer;
function stopReel() { clearInterval(reelTimer); }
function startReel() {
    if (reduceMotion) return;
    const imgs = $$('.portal-main img');
    const bars = $$('.portal-main .bars i');
    if (imgs.length < 2) return;
    let i = 0;
    reelTimer = setInterval(() => {
        imgs[i].classList.remove('is-on'); bars[i]?.classList.remove('is-on');
        i = (i + 1) % imgs.length;
        imgs[i].classList.add('is-on'); bars[i]?.classList.add('is-on');
        $('#reelNum').textContent = pad2(i + 1);
        $('#reelCap').textContent = imgs[i].alt;
    }, 5200);
}

const revealer = 'IntersectionObserver' in window && !reduceMotion
    ? new IntersectionObserver(entries => entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add('is-in'); revealer.unobserve(en.target); }
    }), { rootMargin: '0px 0px -8% 0px' })
    : null;
if (revealer) document.documentElement.classList.add('reveal');
function observeReveals() {
    $$('[data-reveal]', main).forEach(el => revealer ? revealer.observe(el) : el.classList.add('is-in'));
}

document.addEventListener('pointermove', e => {
    const el = e.target.closest?.('.lit');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

// Press "/" to jump to search.
document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.target.closest('input, textarea, [contenteditable]')) return;
    const input = $('#heroQ');
    if (!input) return;
    e.preventDefault();
    input.focus();
    input.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
});

setInterval(tickClock, 15000);

// ---------- Start ----------

$('#footerDestinations').innerHTML = destinations.map(d => `<li><a href="/destinations/${d.id}" data-link>${esc(d.name)}</a></li>`).join('');
$('#year').textContent = new Date().getFullYear();
$('#tripCount').textContent = trip.ids().length;
route({ focus: false });
