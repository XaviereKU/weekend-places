const regionsEl = document.getElementById("regions");
const cardsEl = document.getElementById("cards");
const countEl = document.getElementById("count");
const mapEl = document.getElementById("map");
const indoorBtn = document.getElementById("indoor-only");

// 장소가 아직 없는 지역에서 지도를 맞출 중심점
const REGION_CENTER = {
  서울: [37.5665, 126.978],
  부산: [35.1796, 129.0756],
  강릉: [37.7519, 128.8761],
  제주: [33.3617, 126.5292],
};
const KOREA_CENTER = [36.3, 127.8];

let data = { regions: [], places: [] };
let map = null;
let markerLayer = null;
let entries = []; // { card, marker } 쌍: 카드와 마커를 함께 강조하기 위함
let currentRegion = null;
let indoorOnly = false; // '실내만' 버튼: 비 오는 날 실내 장소만 보기

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  Object.assign(node, attrs);
  if (text !== undefined) node.textContent = text;
  return node;
}

function setupMap() {
  if (typeof L === "undefined") {
    mapEl.classList.add("map-error");
    mapEl.textContent = "지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.";
    return;
  }
  // 휴대폰에서는 한 손가락으로 쓸어도 지도가 아니라 페이지가 스크롤되게 하고, 두 손가락으로 지도를 조작
  map = L.map(mapEl, { scrollWheelZoom: false, dragging: !L.Browser.mobile }).setView(KOREA_CENTER, 7);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  markerLayer = L.layerGroup().addTo(map);
}

function pinIcon(num) {
  return L.divIcon({
    className: "",
    html: `<div class="pin">${num}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}

// 위키미디어 썸네일 주소에서 원본 파일 페이지(저작자·라이선스 안내) 주소를 만든다
// (위키미디어 공용 파일과 한국어 위키백과에만 올라간 파일 둘 다)
function creditPage(url) {
  const m = /\/wikipedia\/(commons|ko)\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)\//.exec(url || "");
  if (!m) return null;
  return m[1] === "commons"
    ? `https://commons.wikimedia.org/wiki/File:${m[2]}`
    : `https://ko.wikipedia.org/wiki/파일:${m[2]}`;
}

function placeImage(p) {
  const figure = el("figure", { className: "photo" });
  const img = el("img", { src: p.image, alt: `${p.name} 사진`, loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => figure.remove()); // 사진이 안 열리면 자리를 비우지 않고 뺀다
  figure.append(img);
  const credit = creditPage(p.image);
  if (credit) {
    const a = el("a", { href: credit, target: "_blank", rel: "noopener noreferrer", className: "credit" }, "사진 출처");
    a.addEventListener("click", (e) => e.stopPropagation());
    figure.append(a);
  }
  return figure;
}

function popupContent(p) {
  const box = el("div", { className: "popup" });
  box.append(el("strong", {}, p.name), el("span", {}, p.desc));
  return box;
}

function highlight(index) {
  entries.forEach(({ card, marker }, i) => {
    const on = i === index;
    card.classList.toggle("active", on);
    marker?.getElement()?.querySelector(".pin")?.classList.toggle("active", on);
  });
}

function focusPlace(index) {
  highlight(index);
  const { marker } = entries[index];
  if (!marker) return;
  map.setView(marker.getLatLng(), Math.max(map.getZoom(), 13));
  marker.openPopup();
}

function updateMap(region, places) {
  if (!map) return [];
  // 지역을 바꿀 때는 애니메이션 없이 바로 옮긴다.
  // (Leaflet 은 확대 애니메이션이 진행 중이면 새 이동 요청을 무시해서, 빠르게 지역을 바꾸면 지도가 안 움직임)
  markerLayer.clearLayers();
  const markers = places.map((p, i) => {
    if (typeof p.lat !== "number" || typeof p.lng !== "number") return null;
    const marker = L.marker([p.lat, p.lng], { icon: pinIcon(i + 1), title: p.name })
      .bindPopup(popupContent(p))
      .on("click", () => {
        highlight(i);
        entries[i].card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    markerLayer.addLayer(marker);
    return marker;
  });

  const points = markers.filter(Boolean).map((m) => m.getLatLng());
  if (points.length) {
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 13, animate: false });
  } else {
    map.setView(REGION_CENTER[region] || KOREA_CENTER, REGION_CENTER[region] ? 10 : 7, { animate: false });
  }
  return markers;
}

function showRegion(region) {
  for (const btn of regionsEl.children) {
    btn.setAttribute("aria-pressed", String(btn.dataset.region === region));
  }

  currentRegion = region;
  const places = data.places.filter((p) => p.region === region && (!indoorOnly || p.indoor === true));
  const markers = updateMap(region, places);
  cardsEl.replaceChildren();
  entries = [];

  if (places.length === 0) {
    countEl.textContent = "";
    const message = indoorOnly
      ? `${region}에는 아직 실내 장소가 없어요. '실내만'을 끄면 모든 장소를 볼 수 있어요.`
      : `${region} 장소는 아직 준비 중이에요.`;
    cardsEl.append(el("p", { className: "empty" }, message));
    return;
  }

  countEl.textContent = indoorOnly
    ? `${region}에서 비 와도 갈 만한 실내 장소 ${places.length}곳`
    : `${region}에서 갈 만한 곳 ${places.length}곳`;
  places.forEach((p, i) => {
    const card = el("article", { className: "card", tabIndex: 0 });
    const head = el("div", { className: "card-head" });
    head.append(el("span", { className: "num" }, String(i + 1)), el("h2", {}, p.name));
    const link = el("a", { href: p.source, target: "_blank", rel: "noopener noreferrer" }, "참고 자료 보기 →");
    link.addEventListener("click", (e) => e.stopPropagation());
    const tags = el("div", { className: "tags" });
    tags.append(el("span", { className: "kind" }, p.kind));
    if (p.indoor === true) tags.append(el("span", { className: "kind indoor" }, "실내"));
    if (p.image) card.append(placeImage(p));
    card.append(tags, head, el("p", {}, p.desc), link);

    card.addEventListener("click", () => focusPlace(i));
    card.addEventListener("keydown", (e) => {
      if (e.target === card && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        focusPlace(i);
      }
    });

    cardsEl.append(card);
    entries.push({ card, marker: markers[i] || null });
  });
}

async function init() {
  setupMap();
  try {
    const res = await fetch("data/places.json");
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch (err) {
    cardsEl.append(el("p", { className: "empty" },
      "장소 데이터를 불러오지 못했어요. 로컬 웹 서버로 열어 주세요 (예: python3 -m http.server)."));
    return;
  }

  for (const region of data.regions) {
    const btn = el("button", { type: "button" }, region);
    btn.dataset.region = region;
    btn.addEventListener("click", () => showRegion(region));
    regionsEl.append(btn);
  }
  indoorBtn.addEventListener("click", () => {
    indoorOnly = !indoorOnly;
    indoorBtn.setAttribute("aria-pressed", String(indoorOnly));
    if (currentRegion) showRegion(currentRegion);
  });

  if (data.regions.length) showRegion(data.regions[0]);
}

init();
