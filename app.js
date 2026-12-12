const regionsEl = document.getElementById("regions");
const cardsEl = document.getElementById("cards");
const countEl = document.getElementById("count");

let data = { regions: [], places: [] };

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  Object.assign(node, attrs);
  if (text !== undefined) node.textContent = text;
  return node;
}

function showRegion(region) {
  for (const btn of regionsEl.children) {
    btn.setAttribute("aria-pressed", String(btn.dataset.region === region));
  }

  const places = data.places.filter((p) => p.region === region);
  cardsEl.replaceChildren();

  if (places.length === 0) {
    countEl.textContent = "";
    cardsEl.append(el("p", { className: "empty" }, `${region} 장소는 아직 준비 중이에요.`));
    return;
  }

  countEl.textContent = `${region}에서 갈 만한 곳 ${places.length}곳`;
  for (const p of places) {
    const card = el("article", { className: "card" });
    card.append(
      el("span", { className: "kind" }, p.kind),
      el("h2", {}, p.name),
      el("p", {}, p.desc),
      el("a", { href: p.source, target: "_blank", rel: "noopener noreferrer" }, "참고 자료 보기 →")
    );
    cardsEl.append(card);
  }
}

async function init() {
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
  if (data.regions.length) showRegion(data.regions[0]);
}

init();
