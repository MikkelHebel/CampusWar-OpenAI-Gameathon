"use strict";

const $ = (selector) => document.querySelector(selector);
const clanTypes = ["Open to all", "Casual", "Competitive"];
const state = { view: "battle", user: null, clockOffset: 0, groups: [], loaded: false, busy: false, fetching: false, renaming: false };
const createDialog = $("#create-dialog");
const createForm = $("#create-form");
const joinDialog = $("#join-dialog");
const joinForm = $("#join-form");
const colorDialog = $("#color-dialog");
const colorForm = $("#color-form");
const usernameDialog = $("#username-dialog");
const usernameForm = $("#username-form");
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
    const component = ((value >> shift) & 255) / 255;
    return component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0) > 0.179 ? "#000000" : "#ffffff";
}

function countdown(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function options(select, values, label) {
  select.replaceChildren();
  if (label) select.add(new Option(label, ""));
  for (const value of values) select.add(new Option(value, value));
}

function membership() {
  return state.groups.find(group => group.isMember);
}

function actionButton(title, onClick, disabled = false) {
  const button = element("button", title);
  button.type = "button";
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}

function directory() {
  const category = $("#filter").value;
  const query = $("#search").value.trim().toLowerCase();
  const matches = state.groups.filter(group => (!category || category === group.category) &&
    [group.name, group.description].some(value => value.toLowerCase().includes(query)));
  $("#directory-count").textContent = state.loaded ? matches.length + " of " + state.groups.length : "";
  $("#new-group").disabled = !state.user?.authenticated || Boolean(membership());
  const container = $("#groups");
  container.replaceChildren();
  if (!state.loaded) return;
  if (!matches.length) {
    container.append(element("p", "No clans match your filters.", "status"));
    return;
  }

  for (const group of matches) {
    const needsCode = group.joinPolicy === "invite";
    const row = element("article", "", "clan-card");
    const banner = element("header", "", "clan-banner");
    banner.style.setProperty("--clan-color", group.color);
    banner.style.setProperty("--clan-ink", contrastingInk(group.color));
    if (group.secondary) banner.style.setProperty("--clan-secondary", group.secondary);
    banner.append(element("h3", group.name));

    const copy = element("div", "", "row-copy");
    if (group.description) copy.append(element("p", group.description, "muted"));
    const metadata = element("div", "", "card-tags");
    metadata.append(element("span", group.isSchool ? "University" : group.category, "badge"),
      element("span", needsCode ? "Invite only" : "Open", "badge access"));
    copy.append(metadata);

    const actions = element("div", "", "row-actions");
    actions.append(element("span", group.count + (group.count === 1 ? " member" : " members"), "muted"),
      element("span", group.wins + " wins", "win-total"));
    if (group.isMember) {
      actions.append(element("span", "Joined", "badge"));
    } else {
      const label = needsCode ? "Enter code" : "Join";
      const join = actionButton(label, () => {
        if (needsCode) openInviteDialog(group);
        else act({ action: "join", id: group.id });
      }, Boolean(membership()));
      join.setAttribute("aria-label", label + " " + group.name);
      actions.append(join);
    }

    const body = element("div", "", "clan-body");
    body.append(copy, actions);
    row.append(banner, body);
    container.append(row);
  }
}

function renderMembership() {
  const container = $("#my-clan");
  const group = membership();
  if (!group) {
    container.replaceChildren(element("p", "You haven’t joined a clan.", "muted"));
    return;
  }
  const roster = element("ul", "", "members");
  for (const member of group.members ?? []) {
    roster.append(element("li", member.display_name + (member.isYou ? " (you)" : "")));
  }
  container.replaceChildren(element("h3", group.name), element("p", group.wins + " match wins", "muted"), roster,
    actionButton("Leave clan", () => act({ action: "leave", id: group.id })));
  if (group.isOwner) {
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
          renderMembership();
          $("#invite-code")?.select();
        }
      }),
      actionButton("Revoke code", async () => {
        if (await act({ action: "revoke-invite", id: group.id })) {
          displayedInvite = null;
          renderMembership();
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

function openInviteDialog(group) {
  selectedClan = group.id;
  joinForm.reset();
  $("#join-title").textContent = "Join " + group.name;
  $("#join-message").textContent = "";
  joinDialog.showModal();
}

function updateView() {
  state.view = location.hash === "#clans" ? "clan" : "battle";
  $("#battle-view").hidden = state.view !== "battle";
  $("#clans-view").hidden = state.view !== "clan";
  $("#account-layout").hidden = !state.user?.authenticated;
  $("#guest-clans").hidden = state.user?.authenticated !== false;
  for (const value of ["battle", "clan"]) {
    const link = $("#tab-" + value);
    if (value === state.view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (state.view === "clan") readClans();
}

async function requestJson(path, body) {
  const request = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined;
  const response = await fetch(path, request);
  if (!response.headers.get("Content-Type")?.includes("application/json")) throw new Error("Couldn’t reach CampusWar. Reload and try again.");
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "Couldn’t reach CampusWar.");
    error.profile = data.profile;
    throw error;
  }
  return data;
}

function updateProfile(profile) {
  if (state.user?.name !== profile.name || state.user?.authenticated !== profile.authenticated) {
    const username = actionButton(profile.name, () => {
      usernameForm.elements.username.value = state.user.name;
      $("#username-message").textContent = "";
      usernameDialog.showModal();
      updateRenameClock();
    });
    username.classList.add("username-button");
    username.setAttribute("aria-label", "Change username: " + profile.name);
    const accountLink = element("a", profile.authenticated ? "Sign out" : "Sign in with ChatGPT");
    accountLink.href = profile.authenticated ? "/signout-with-chatgpt?return_to=%2F" : "/signin-with-chatgpt?return_to=%2F";
    accountLink.target = "_top";
    $("#account").replaceChildren(username, accountLink);
  }
  state.user = profile;
  state.clockOffset = profile.now - Date.now();
  if (usernameDialog.open) updateRenameClock();
  updateView();
}

function updateRenameClock() {
  const remaining = state.user.nextChangeAt - (Date.now() + state.clockOffset);
  $("#rename-cooldown").textContent = remaining > 0
    ? "You can change your username again in " + countdown(remaining) + "."
    : "You can change your username once every 10 minutes.";
  $("#save-username").disabled = remaining > 0 || state.renaming;
}

async function readProfile() {
  try { updateProfile(await requestJson("/api/profile")); }
  catch (error) { $("#battle-status").textContent = error.message; }
}

async function readClans() {
  if (!state.user?.authenticated || state.fetching) return;
  state.fetching = true;
  try {
    const data = await requestJson("/api/groups");
    const changed = !state.loaded || JSON.stringify(state.groups) !== JSON.stringify(data.groups);
    state.groups = data.groups;
    state.loaded = true;
    if (changed) {
      directory();
      renderMembership();
    }
    if ($("#status").dataset.connectionError) {
      $("#status").textContent = "";
      delete $("#status").dataset.connectionError;
    }
  } catch (error) {
    $("#status").textContent = error.message;
    $("#status").dataset.connectionError = "true";
  } finally {
    state.fetching = false;
  }
}

async function act(body, message = $("#status")) {
  if (state.busy) return;
  state.busy = true;
  message.textContent = "";
  try {
    const result = await requestJson("/api/groups", body);
    for (const dialog of [createDialog, joinDialog, colorDialog]) if (dialog.open) dialog.close();
    if (body.action === "leave" && displayedInvite?.id === body.id) displayedInvite = null;
    await readClans();
    return result;
  } catch (error) {
    message.textContent = error.message;
  } finally {
    state.busy = false;
  }
}

usernameForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const save = $("#save-username");
  const message = $("#username-message");
  if (save.disabled) return;
  state.renaming = true;
  save.disabled = true;
  message.textContent = "";
  try {
    updateProfile(await requestJson("/api/profile", { name: usernameForm.elements.username.value }));
    usernameDialog.close();
  } catch (error) {
    if (error.profile) updateProfile(error.profile);
    message.textContent = error.message;
  } finally {
    state.renaming = false;
    updateRenameClock();
  }
});

window.addEventListener("hashchange", updateView);
$("#cancel-username").addEventListener("click", () => usernameDialog.close());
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
  const clan = membership();
  if (clan?.isOwner) act({ action: "color", id: clan.id, color: colorForm.elements.color.value }, $("#color-message"));
});
$("#cancel-create").addEventListener("click", () => createDialog.close());
$("#new-group").addEventListener("click", () => {
  createForm.reset();
  $("#form-message").textContent = "";
  options(createForm.elements.category, clanTypes);
  createDialog.showModal();
});
createForm.addEventListener("submit", (event) => {
  event.preventDefault();
  act({ ...Object.fromEntries(new FormData(createForm)), action: "create", kind: "clan" }, $("#form-message"));
});
options($("#filter"), clanTypes, "All categories");
updateView();
readProfile();
setInterval(() => {
  if (usernameDialog.open && state.user) updateRenameClock();
}, 1000);
setInterval(() => {
  if (!document.hidden && state.view === "clan" && !state.busy) readClans();
}, 5000);
