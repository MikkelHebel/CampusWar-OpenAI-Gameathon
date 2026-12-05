"use strict";

const $ = (selector) => document.querySelector(selector);
const categories = { lobby: ["Casual", "Competitive", "Playtest"], clan: ["Open to all", "Casual", "Competitive"] };
const state = { kind: "lobby", user: null, groups: [], ready: false, busy: false, refreshing: false };
const dialog = $("#create-dialog");
const form = $("#create-form");
const joinDialog = $("#join-dialog");
const joinForm = $("#join-form");
let selectedClan = null;
let displayedInvite = null;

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
  container.classList.toggle("clan-cards", kind === "clan");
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
    if (kind === "clan") row.classList.add("clan-card");
    if (group.isSchool) row.classList.add("school", "school-" + group.name.toLowerCase());
    const copy = element("div", "", "row-copy");
    copy.append(element("h3", group.name));
    if (group.description) copy.append(element("p", group.description, "muted"));
    const access = group.joinPolicy === "invite" ? "Invite only" : "Open";
    const metadata = element("div", "", "card-tags");
    metadata.append(element("span", group.isSchool ? "University" : group.category, "badge"));
    if (kind === "clan") metadata.append(element("span", access, "badge access"));
    copy.append(metadata);
    const actions = element("div", "", "row-actions");
    const count = (group.isSchool ? group.count : group.count + "/" + group.capacity) +
      (kind === "lobby" ? " players" : " members");
    actions.append(element("span", count, "muted"));
    if (kind === "clan") actions.append(element("span", (group.wins ?? 0) + " wins", "win-total"));
    if (group.isMember) {
      actions.append(element("span", "Joined", "badge"));
    } else {
      const full = group.count >= group.capacity;
      const label = full ? "Full" : group.joinPolicy === "invite" ? "Enter code" : "Join";
      const join = actionButton(label, () => {
        if (group.joinPolicy === "invite") openInviteDialog(group);
        else act({ action: "join", id: group.id });
      }, full || Boolean(membership(kind)));
      join.setAttribute("aria-label", label + " " + group.name);
      actions.append(join);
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
    const heading = element("h3", group.name);
    const details = kind === "clan" ? element("p", (group.wins ?? 0) + " match wins", "muted") : "";
    container.replaceChildren(heading, details, roster,
      actionButton(close ? "Close lobby" : "Leave " + kind, () => {
        if (!close || window.confirm("Close this lobby for everyone?")) act({ action: "leave", id: group.id });
      }));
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

function tab(kind) {
  state.kind = kind;
  $("#scheduled").hidden = kind !== "lobby";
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
    const result = await payload(await fetch("/api/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }));
    if (dialog.open) dialog.close();
    if (joinDialog.open) joinDialog.close();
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
$("#cancel-create").addEventListener("click", () => dialog.close());
$("#new-group").addEventListener("click", () => {
  form.reset();
  $("#dialog-title").textContent = "Create " + state.kind;
  $("#capacity-label").hidden = state.kind === "clan";
  $("#access-label").hidden = state.kind !== "clan";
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
