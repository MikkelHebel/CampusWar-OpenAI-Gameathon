"use strict";

const $ = (selector) => document.querySelector(selector);
const categories = { lobby: ["Casual", "Competitive", "Playtest"], clan: ["Open to all", "Casual", "Competitive"] };
const state = { kind: "lobby", user: null, groups: [], ready: false, busy: false, refreshing: false };
const dialog = $("#create-dialog");
const form = $("#create-form");
const joinDialog = $("#join-dialog");
const joinForm = $("#join-form");
const colorDialog = $("#color-dialog");
const colorForm = $("#color-form");
let selectedClan = null;
let displayedInvite = null;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function contrastingInk(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift) => {
    const normalized = ((value >> shift) & 255) / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

function options(select, values, label) {
  select.replaceChildren();
  if (label) select.add(new Option(label, ""));
  for (const value of values) select.add(new Option(value, value));
}

function membership(kind) {
  return state.groups.find(group => group.kind === kind && group.isMember);
}

function actionButton(title, onClick, disabled = false) {
  const button = element("button", title);
  button.type = "button";
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}

function directory() {
  const { kind, groups, ready } = state;
  const category = $("#filter").value;
  const query = $("#search").value.trim().toLowerCase();
  const available = groups.filter(group => group.kind === kind);
  const matches = available.filter(group =>
    (!category || category === group.category) &&
    [group.name, group.description].some(value => value.toLowerCase().includes(query))
  );
  $("#directory-count").textContent = ready ? matches.length + " of " + available.length : "";
  $("#new-group").disabled = !state.user || Boolean(membership(kind));

  const container = $("#groups");
  container.replaceChildren();
  container.classList.toggle("clan-list", kind === "clan");
  if (!ready) return;
  if (!matches.length) {
    const label = available.length ? "No results match your filters." :
      kind === "lobby" ? "No open lobbies yet. Create one to get your team together." :
        "No clans yet. Start one or check back when teammates have joined.";
    container.append(element("p", label, "status"));
    return;
  }

  for (const group of matches) {
    const isClan = group.kind === "clan";
    const full = !isClan && group.count >= group.capacity;
    const needsCode = group.joinPolicy === "invite";
    const row = element("article", "", isClan ? "clan-card" : "row");
    const copy = element("div", "", "row-copy");
    if (!isClan) copy.append(element("h3", group.name));
    if (group.description) copy.append(element("p", group.description, "muted"));
    const metadata = element("div", "", "card-tags");
    metadata.append(element("span", group.isSchool ? "University" : group.category, "badge"));
    if (isClan) metadata.append(element("span", needsCode ? "Invite only" : "Open", "badge access"));
    copy.append(metadata);

    const actions = element("div", "", "row-actions");
    const count = isClan ? group.count + (group.count === 1 ? " member" : " members") :
      group.count + "/" + group.capacity + " players";
    actions.append(element("span", count, "muted"));
    if (isClan) actions.append(element("span", (group.wins ?? 0) + " wins", "win-total"));
    if (group.isMember) {
      actions.append(element("span", "Joined", "badge"));
    } else {
      const label = full ? "Full" : needsCode ? "Enter code" : "Join";
      const join = actionButton(label, () => {
        if (needsCode) openInviteDialog(group);
        else act({ action: "join", id: group.id });
      }, full || Boolean(membership(kind)));
      join.setAttribute("aria-label", label + " " + group.name);
      actions.append(join);
    }

    if (isClan) {
      const banner = element("header", "", "clan-banner");
      banner.style.setProperty("--clan-color", group.color);
      banner.style.setProperty("--clan-ink", contrastingInk(group.color));
      if (group.secondary) banner.style.setProperty("--clan-secondary", group.secondary);
      banner.append(element("h3", group.name));
      const body = element("div", "", "clan-body");
      body.append(copy, actions);
      row.append(banner, body);
    } else {
      row.append(copy, actions);
    }
    container.append(row);
  }
}

function memberships() {
  for (const kind of ["lobby", "clan"]) {
    const container = $("#my-" + kind);
    const group = membership(kind);
    if (!group) {
      container.replaceChildren(element("p", "You haven’t joined a " + kind + ".", "muted"));
      continue;
    }
    const roster = element("ul", "", "members");
    for (const member of group.members ?? []) {
      roster.append(element("li", member.display_name + (member.isYou ? " (you)" : "")));
    }
    const close = kind === "lobby" && group.isOwner;
    const heading = element("h3", group.name);
    const details = kind === "clan" ? element("p", (group.wins ?? 0) + " match wins", "muted") : "";
    container.replaceChildren(heading, details, roster,
      actionButton(close ? "Close lobby" : "Leave " + kind, () => {
        if (!close || window.confirm("Close this lobby for everyone?")) act({ action: "leave", id: group.id });
      }));
    if (kind === "clan" && group.isOwner) {
      container.append(actionButton("Change clan color", () => {
        colorForm.elements.color.value = group.color;
        $("#color-message").textContent = "";
        colorDialog.showModal();
      }));
    }
    if (group.isOwner && group.joinPolicy === "invite") {
      const actions = element("div", "", "invite-controls");
      actions.append(
        actionButton("Generate invite code", async () => {
          const result = await act({ action: "invite", id: group.id });
          if (result) {
            displayedInvite = { id: group.id, code: result.code };
            memberships();
            $("#invite-code")?.select();
          }
        }),
        actionButton("Revoke code", async () => {
          const result = await act({ action: "revoke-invite", id: group.id });
          if (result) {
            displayedInvite = null;
            memberships();
          }
        })
      );
      container.append(actions);
      if (displayedInvite?.id === group.id) {
        const label = element("label", "Share this invite code", "invite-code");
        const input = element("input");
        input.id = "invite-code";
        input.readOnly = true;
        input.value = displayedInvite.code;
        label.append(input);
        container.append(label);
      }
    }
  }
}

function openInviteDialog(group) {
  selectedClan = group.id;
  joinForm.reset();
  $("#join-title").textContent = "Join " + group.name;
  $("#join-message").textContent = "";
  joinDialog.showModal();
}

function updateAccountView() {
  const guest = state.user?.authenticated === false;
  $("#account-layout").hidden = guest;
  $("#guest-clans").hidden = !guest || state.kind !== "clan";
}

function tab(kind) {
  state.kind = kind;
  $("#scheduled").hidden = kind !== "lobby";
  updateAccountView();
  for (const value of ["lobby", "clan"]) {
    const link = $("#tab-" + value);
    if (value === kind) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  $("#title").textContent = kind === "lobby" ? "Multiplayer lobby" : "Clan headquarters";
  $("#hero-description").textContent = kind === "lobby"
    ? "Find a room and bring your teammates together."
    : "Choose a school clan or create one with your teammates.";
  $("#directory-title").textContent = kind === "lobby" ? "Custom lobbies" : "Clan directory";
  $("#new-group").textContent = "Create " + kind;
  $("#search").placeholder = kind === "lobby" ? "Search lobbies" : "Search clans";
  $("#search").value = "";
  options($("#filter"), categories[kind], "All categories");
  directory();
}

async function payload(response) {
  const contentType = response.headers.get("Content-Type") || "";
  if (!contentType.includes("application/json")) throw new Error("Couldn’t reach CampusWar. Reload and try again.");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Couldn’t reach CampusWar.");
  return data;
}

async function refresh() {
  if (state.refreshing) return;
  state.refreshing = true;
  try {
    const data = await payload(await fetch("/api/groups"));
    const changed = !state.ready || JSON.stringify(state.groups) !== JSON.stringify(data.groups);
    if (state.user?.name !== data.user.name || state.user?.authenticated !== data.user.authenticated ||
        state.user?.displayName !== data.user.displayName) {
      const account = $("#account");
      const signedIn = data.user.authenticated;
      const link = element("a", signedIn ? "Sign out" : "Sign in with ChatGPT");
      link.href = signedIn ? "/signout-with-chatgpt?return_to=%2F" : "/signin-with-chatgpt?return_to=%2F";
      link.target = "_top";
      const name = signedIn ? data.user.displayName : data.user.name + " (guest)";
      account.replaceChildren(element("span", name + " · "), link);
    }
    state.user = data.user;
    state.groups = data.groups;
    state.ready = true;
    updateAccountView();
    if ($("#status").dataset.connectionError || $("#status").textContent === "Connecting to CampusWar…") {
      $("#status").textContent = "";
      delete $("#status").dataset.connectionError;
    }
    if (changed) {
      directory();
      memberships();
    }
  } catch (error) {
    $("#status").textContent = error.message;
    $("#status").dataset.connectionError = "true";
  } finally {
    state.refreshing = false;
  }
}

async function act(body, message = $("#status")) {
  if (state.busy) return;
  state.busy = true;
  message.textContent = "";
  try {
    const result = await payload(await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }));
    if (dialog.open) dialog.close();
    if (joinDialog.open) joinDialog.close();
    if (colorDialog.open) colorDialog.close();
    if (body.action === "leave" && displayedInvite?.id === body.id) displayedInvite = null;
    if (!state.refreshing) await refresh();
    return result;
  } catch (error) {
    message.textContent = error.message;
  } finally {
    state.busy = false;
  }
}

const updateView = () => tab(location.hash === "#clans" ? "clan" : "lobby");
window.addEventListener("hashchange", updateView);
$("#cancel-join").addEventListener("click", () => joinDialog.close());
joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  act({ action: "join", id: selectedClan, code: joinForm.elements.code.value }, $("#join-message"));
});
$("#filter").addEventListener("change", directory);
$("#search").addEventListener("input", directory);
$("#cancel-color").addEventListener("click", () => colorDialog.close());
colorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const clan = membership("clan");
  if (clan?.isOwner) act({ action: "color", id: clan.id, color: colorForm.elements.color.value }, $("#color-message"));
});
$("#cancel-create").addEventListener("click", () => dialog.close());
$("#new-group").addEventListener("click", () => {
  form.reset();
  $("#dialog-title").textContent = "Create " + state.kind;
  $("#capacity-label").hidden = state.kind === "clan";
  $("#access-label").hidden = state.kind !== "clan";
  $("#clan-color-label").hidden = state.kind !== "clan";
  $("#form-message").textContent = "";
  options(form.elements.category, categories[state.kind]);
  dialog.showModal();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  act({ ...Object.fromEntries(new FormData(form)), action: "create", kind: state.kind }, $("#form-message"));
});
updateView();
refresh();
setInterval(() => { if (!document.hidden && !state.busy) refresh(); }, 4000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && !state.busy) refresh(); });
