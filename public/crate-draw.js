const rarityColors = ['#bdb694', '#77a578', '#77a3bf', '#ae92c1', '#dfa949'];

export function blueprintEffect(kind, level) {
  switch (kind) {
    case 'Factory': return `Produces ${level} soldier${level === 1 ? '' : 's'} per second.`;
    case 'Missile Silo': return `Clears up to ${1 + 2 * level} enemy tiles.`;
    case 'Auto Collect': return `Collects friendly depots within ${2 + level} tiles.`;
    case 'Hospital': return `Boosts defense by 20% within ${2 + level} tiles.`;
    case 'Gift': return `Transfers up to ${50 * level} resources to a teammate.`;
  }
}

export function showBuildingSprite(element, kind, tier, kinds, hasRaritySprites) {
  element.classList.toggle('rarity-sprite', hasRaritySprites);
  element.style.backgroundPositionX = (100 * kinds.indexOf(kind) / Math.max(1, kinds.length - 1)) + '%';
  element.style.backgroundPositionY = (hasRaritySprites ? tier * 25 : 0) + '%';
}

export function setupCrateDraw({ $, rarities, kinds, hasRaritySprites, action, deploy }) {
  const dialog = $('supplyDraw');
  const menu = $('supplyMenu');
  const tierSelect = $('supplyTier');
  const openButton = $('openSupply');
  const status = $('supplyStatus');
  const placement = $('supplyPlacement');
  const build = $('supplyBuild');
  const upgrade = $('supplyUpgrade');
  const holder = $('supplyCards');
  let snapshot, displayed, picked, submitted, error, dealing = false, timer;
  let bankKey;

  const cards = Array.from({ length: 3 }, (_, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'supply-card';
    button.style.setProperty('--deal-delay', (650 + index * 180) + 'ms');
    button.innerHTML = `<span class="supply-inner">
      <span class="supply-face supply-back" aria-hidden="true">◆</span>
      <span class="supply-face supply-front">
        <span class="supply-rarity"></span><span class="supply-model" aria-hidden="true"></span>
        <strong class="supply-name"></strong><span class="supply-effect"></span><span class="supply-pick"></span>
      </span>
    </span>`;
    button.onclick = () => send({ type: 'choose-blueprint', draw: displayed.id, kind: displayed.offers[index] });
    holder.append(button);
    return button;
  });

  function send(order) {
    if (submitted || dealing || snapshot?.closed) return;
    submitted = order;
    error = '';
    updateControls();
    action(order);
  }

  function syncBank(crates) {
    const counts = rarities.map((_, tier) => crates.filter(crate => crate === tier).length);
    const key = counts.join(',');
    if (key === bankKey) return;
    bankKey = key;
    const previous = tierSelect.value;
    const tiers = counts.flatMap((count, tier) =>
      count ? [new Option(`${rarities[tier]} · ${count} banked`, tier)] : []);
    tierSelect.replaceChildren(...(tiers.length ? tiers : [new Option('No crates banked', '')]));
    if (tiers.some(option => option.value === previous)) tierSelect.value = previous;
  }

  function paintCards() {
    for (const [index, card] of cards.entries()) {
      const kind = displayed?.offers[index];
      if (!kind) {
        card.setAttribute('aria-label', 'Unrevealed blueprint ' + (index + 1));
        card.classList.remove('is-picked', 'is-passed');
        continue;
      }
      const tier = displayed.tier;
      const level = 2 ** tier;
      const choice = picked ? (picked.kind === kind ? 'Kept' : 'Passed') : 'Keep blueprint';
      card.classList.toggle('is-picked', choice === 'Kept');
      card.classList.toggle('is-passed', choice === 'Passed');
      card.style.setProperty('--supply-tier', rarityColors[tier]);
      card.querySelector('.supply-rarity').textContent = `${rarities[tier]} · Level ${level}`;
      showBuildingSprite(card.querySelector('.supply-model'), kind, tier, kinds, hasRaritySprites);
      card.querySelector('.supply-name').textContent = kind;
      card.querySelector('.supply-effect').textContent = blueprintEffect(kind, level);
      card.querySelector('.supply-pick').textContent = choice;
      card.setAttribute('aria-label', `${choice}: ${rarities[tier]} ${kind}, level ${level}`);
    }
  }

  function updateControls() {
    const me = snapshot?.me;
    const openDraw = me?.crateDraw;
    const available = me?.crates.length ?? 0;
    const locked = Boolean(submitted) || dealing || Boolean(snapshot?.closed);
    menu.hidden = !me || Boolean(snapshot?.closed);
    menu.textContent = openDraw ? 'Supply · Pick' : available ? 'Supply · ' + available : 'Supply';
    menu.classList.toggle('is-ready', Boolean(openDraw || available));
    syncBank(me?.crates ?? []);
    tierSelect.disabled = openButton.disabled = locked || Boolean(openDraw) || !available;
    openButton.textContent = dealing || submitted?.type === 'open-crate' ? 'Opening…'
      : openDraw ? 'Pick a blueprint' : picked ? 'Open another crate' : 'Open crate';
    cards.forEach(card => { card.disabled = locked || !openDraw; });
    placement.hidden = !picked;
    build.disabled = !picked || locked;
    upgrade.disabled = !picked || locked || !snapshot?.buildings.some(b => b.mine && b.kind === picked.kind);

    const text = error || (dealing ? 'Dealing three blueprints…'
      : submitted?.type === 'choose-blueprint' ? 'Keeping your blueprint…'
      : submitted ? 'Opening crate…'
      : openDraw ? 'Choose one blueprint from the draw.'
      : picked ? `${picked.kind} kept. Deploy it now or find it later in Command.`
      : available ? 'Choose a crate tier and open it.'
      : 'Capture a depot or tap a ready depot your campus controls to earn a crate.');
    if (status.textContent !== text) status.textContent = text;
  }

  function showDraw(draw, animate) {
    clearTimeout(timer);
    displayed = draw;
    picked = null;
    dealing = false;
    dialog.classList.remove('is-dealing', 'is-revealed');
    paintCards();
    if (!draw) return;
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dialog.classList.add('is-revealed');
      return;
    }
    dealing = true;
    void dialog.offsetWidth;
    dialog.classList.add('is-dealing');
    timer = setTimeout(() => {
      dealing = false;
      dialog.classList.replace('is-dealing', 'is-revealed');
      updateControls();
      if (dialog.open && (document.activeElement === document.body || document.activeElement === dialog)) {
        cards[0].focus();
      }
    }, 1540);
  }

  function render(view, completed = []) {
    snapshot = view;
    if (submitted && completed.includes(submitted)) {
      error = view.error || '';
      submitted = null;
    }
    const draw = view.me?.crateDraw;
    if (draw && displayed?.id !== draw.id) showDraw(draw, dialog.open);
    else if (!draw && displayed && !picked) {
      const kept = view.me?.blueprints.find(blueprint => blueprint.id === displayed.id);
      if (kept && dialog.open) {
        picked = kept;
        paintCards();
        updateControls();
        build.focus({ preventScroll: true });
      } else showDraw(null, false);
    }
    if (view.closed && dialog.open) dialog.close();
    updateControls();
  }

  function open() {
    if (!snapshot?.me || snapshot.closed || dialog.open) return;
    error = '';
    showDraw(snapshot.me.crateDraw, false);
    dialog.showModal();
    updateControls();
    if (snapshot.me.crateDraw) cards[0].focus();
    else if (!openButton.disabled) openButton.focus();
  }

  function place(type) {
    if (!picked) return;
    dialog.close();
    deploy(type, picked);
  }

  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    dealing = false;
  });
  menu.onclick = open;
  openButton.onclick = () => send({ type: 'open-crate', tier: Number(tierSelect.value) });
  build.onclick = () => place('build');
  upgrade.onclick = () => place('upgrade');

  return {
    open, render,
    fail(completed, message) {
      if (!submitted || !completed.includes(submitted)) return;
      submitted = null;
      error = message;
      updateControls();
    }
  };
}
