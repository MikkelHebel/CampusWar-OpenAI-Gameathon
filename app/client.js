"use strict";

const $ = (selector) => document.querySelector(selector);
const categories = { lobby: ["Casual", "Competitive", "Playtest"], clan: ["Open to all", "Casual", "Competitive"] };
const state = { kind: "lobby", user: null, groups: [], ready: false, busy: false, refreshing: false };
const dialog = $("#create-dialog");
const form = $("#create-form");

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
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
  if (!ready) return;
  if (!matches.length) {
    const label = available.length ? "No results match your filters." :
      kind === "lobby" ? "No open lobbies yet. Create one to get your team together." :
        "No clans yet. Start one or check back when teammates have joined.";
    container.append(element("p", label, "status"));
    return;
  }

  for (const group of matches) {
    const row = element("article", "", "row");
    const copy = element("div", "", "row-copy");
    copy.append(element("h3", group.name));
    if (group.description) copy.append(element("p", group.description, "muted"));
    copy.append(element("span", group.category, "badge"));
    const actions = element("div", "", "row-actions");
    const count = group.count + "/" + group.capacity + (kind === "lobby" ? " players" : " members");
    actions.append(element("span", count, "muted"));
    if (group.isMember) {
      actions.append(element("span", "Joined", "badge"));
    } else {
      const full = group.count >= group.capacity;
      actions.append(actionButton(full ? "Full" : "Join", () => act({ action: "join", id: group.id }),
        full || Boolean(membership(kind))));
    }
    row.append(copy, actions);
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
    container.replaceChildren(element("h3", group.name), roster,
      actionButton(close ? "Close lobby" : "Leave " + kind, () => {
        if (!close || window.confirm("Close this lobby for everyone?")) act({ action: "leave", id: group.id });
      }));
  }
}

function tab(kind) {
  state.kind = kind;
  for (const value of ["lobby", "clan"]) {
    $("#tab-" + value).setAttribute("aria-pressed", String(value === kind));
  }
  $("#directory-title").textContent = kind === "lobby" ? "Open lobbies" : "Clans";
  $("#new-group").textContent = "Create " + kind;
  $("#search").placeholder = kind === "lobby" ? "Search lobbies" : "Search clans";
  $("#search").value = "";
  options($("#filter"), categories[kind], "All categories");
  directory();
}

async function payload(response) {
  const contentType = response.headers.get("Content-Type") || "";
  if (!contentType.includes("application/json")) throw new Error("Sign in with ChatGPT to access your lobby.");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Couldn’t reach Gameathon.");
  return data;
}

async function refresh() {
  if (state.refreshing) return;
  state.refreshing = true;
  try {
    const data = await payload(await fetch("/api/groups"));
    const changed = !state.ready || JSON.stringify(state.groups) !== JSON.stringify(data.groups);
    if (state.user?.name !== data.user.name) {
      const account = $("#account");
      const signOut = element("a", "Sign out");
      signOut.href = "/signout-with-chatgpt?return_to=%2F";
      signOut.target = "_top";
      account.replaceChildren(element("span", data.user.name + " · "), signOut);
    }
    state.user = data.user;
    state.groups = data.groups;
    state.ready = true;
    if ($("#status").dataset.connectionError || $("#status").textContent === "Connecting to Gameathon…") {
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
    await payload(await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }));
    if (dialog.open) dialog.close();
    if (!state.refreshing) await refresh();
  } catch (error) {
    message.textContent = error.message;
  } finally {
    state.busy = false;
  }
}

$("#tab-lobby").addEventListener("click", () => tab("lobby"));
$("#tab-clan").addEventListener("click", () => tab("clan"));
$("#filter").addEventListener("change", directory);
$("#search").addEventListener("input", directory);
$("#cancel-create").addEventListener("click", () => dialog.close());
$("#new-group").addEventListener("click", () => {
  form.reset();
  $("#dialog-title").textContent = "Create " + state.kind;
  $("#capacity-label").hidden = state.kind === "clan";
  $("#form-message").textContent = "";
  options(form.elements.category, categories[state.kind]);
  dialog.showModal();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  act({ ...Object.fromEntries(new FormData(form)), action: "create", kind: state.kind }, $("#form-message"));
});
tab("lobby");
refresh();
setInterval(() => { if (!document.hidden && !state.busy) refresh(); }, 4000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && !state.busy) refresh(); });
