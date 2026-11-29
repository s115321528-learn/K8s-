const buttons = [...document.querySelectorAll("[data-action]")];
for (const button of buttons)
  button.onclick = async () => {
    const result = document.getElementById("result");
    buttons.forEach((b) => (b.disabled = true));
    result.className = "notice";
    result.textContent = "正在套用事故…";
    try {
      const r = await fetch("/api/incident", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Lab-Token": document.getElementById("token").value,
        },
        body: JSON.stringify({ action: button.dataset.action }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      result.className = "notice success";
      result.textContent = JSON.stringify(data, null, 2);
    } catch (e) {
      result.className = "notice error";
      result.textContent = e.message;
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  };
