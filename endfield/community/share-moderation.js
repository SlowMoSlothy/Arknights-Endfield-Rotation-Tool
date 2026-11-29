// UI visibility is advisory; delete_rotation_share enforces admin access on the server.
(() => {
  const client = typeof supabaseClient !== "undefined" ? supabaseClient : null;
  const listeners = new Set();
  const pending = new Set();
  let isAdmin = false;
  let revision = 0;

  const notify = () => listeners.forEach(listener => listener());

  async function refreshAccess() {
    const request = ++revision;
    isAdmin = false;
    notify();
    if (!client?.auth) return;
    try {
      const user = await client.auth.getUser();
      if (request !== revision || user.error || !user.data?.user) return;
      const role = await client.rpc("is_app_admin");
      if (request !== revision) return;
      isAdmin = !role.error && role.data === true;
      notify();
    } catch { /* Failed or stale checks never expose moderation controls. */ }
  }

  function createDeleteButton(share, onDeleted) {
    if (!isAdmin) return null;
    const code = String(share.short_code || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) return null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "share-delete-button";
    button.textContent = pending.has(code) ? "Deleting…" : "Delete";
    button.disabled = pending.has(code);
    button.title = "Admin: delete this published build";
    button.setAttribute("aria-label", `Delete ${share.title || code} (${code})`);
    button.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      if (!isAdmin || pending.has(code)) return;
      if (!window.confirm(`Delete "${share.title || "Untitled share"}" (${code})?\n\nThis permanently deletes the published build and disables its share link. This cannot be undone.`)) return;
      if (!isAdmin || pending.has(code)) return;
      pending.add(code);
      button.disabled = true;
      button.textContent = "Deleting…";
      notify();
      try {
        const { data, error } = await client.rpc("delete_rotation_share", { p_short_code: code });
        // Another admin may have removed it while the confirmation was open.
        if (error && error.code !== "P0002") throw error;
        if (!error && (data?.deleted !== true || data.short_code !== code)) {
          throw new Error("Deletion was not confirmed by the server");
        }
        await onDeleted();
        showToast(`${code} deleted. Its share link is no longer available.`);
      } catch (error) {
        console.warn("Published build could not be deleted:", error);
        if (error.code === "42501") {
          void refreshAccess();
          showToast("Admin access required. Please sign in again.", "error");
        } else if (error.code === "PGRST202") {
          showToast("Admin deletion needs the database update before it can be used.", "error");
        } else {
          showToast("Could not delete this build. Please try again.", "error");
        }
      } finally {
        pending.delete(code);
        notify();
      }
    });
    return button;
  }

  window.RotationShareModeration = {
    createDeleteButton,
    onChange(listener) { listeners.add(listener); }
  };
  if (client?.auth?.onAuthStateChange) {
    client.auth.onAuthStateChange(() => {
      ++revision;
      isAdmin = false;
      notify();
      // Supabase auth callbacks must not wait on another auth request's session lock.
      window.setTimeout(refreshAccess, 0);
    });
  }
  window.addEventListener("pageshow", refreshAccess);
  window.addEventListener("focus", refreshAccess);
  void refreshAccess();
})();
