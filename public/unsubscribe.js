document.addEventListener('DOMContentLoaded', function () {
  var form = document.getElementById('unsub-form');
  if (!form) return;
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = document.getElementById('submit-btn');
    var msg = document.getElementById('status-msg');
    var phoneInput = document.getElementById('phone');
    if (!btn || !msg || !phoneInput) return;

    btn.disabled = true;
    msg.className = 'msg';
    try {
      var res = await fetch('/api/sms/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phoneInput.value })
      });
      var data = await res.json();
      if (res.ok && data.success) {
        msg.textContent = data.message || 'הוסרת בהצלחה מרשימת התפוצה.';
        msg.className = 'msg ok';
      } else {
        msg.textContent = data.error || 'לא ניתן לבצע את ההסרה כרגע.';
        msg.className = 'msg err';
      }
    } catch (err) {
      msg.textContent = 'שגיאת תקשורת. אנא נסו שוב.';
      msg.className = 'msg err';
    } finally {
      btn.disabled = false;
    }
  });
});
