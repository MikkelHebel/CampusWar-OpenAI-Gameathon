// Mascot selection and timed briefing adapted from campuswar-mascot-tutorial.
export function setupMascotChooser(dialog, onChoose) {
  const choices = [...dialog.querySelectorAll('[data-team]')];
  const status = dialog.querySelector('.join-status');
  let choosing = false;
  let tutorial;

  function reset(message = '') {
    choosing = false;
    for (const choice of choices) choice.disabled = false;
    status.textContent = message;
  }

  for (const button of choices) {
    button.addEventListener('click', async () => {
      if (choosing) return;
      choosing = true;
      for (const choice of choices) choice.disabled = true;
      status.textContent = 'Opening the battlefield…';
      try {
        await onChoose(Number(button.dataset.team), tutorial);
      } catch (error) {
        reset(error.message);
      }
    });
  }

  dialog.addEventListener('cancel', event => {
    if (choosing) event.preventDefault();
  });
  dialog.querySelector('#spectate').addEventListener('click', () => {
    if (!choosing) dialog.close();
  });

  return function open(withTutorial) {
    if (dialog.open) return;
    tutorial = withTutorial;
    dialog.querySelector('h2').textContent = withTutorial ? 'Choose your tutorial mascot' : 'Choose your mascot';
    dialog.querySelector('#enlist-help').textContent = withTutorial
      ? 'Pick a campus guide for a short guest practice walkthrough.'
      : 'Choose a campus for your guest practice match.';
    reset();
    dialog.showModal();
  };
}

export function setupMascotBriefing($) {
  const briefing = $('briefing');
  let timer;

  function dismiss() {
    clearTimeout(timer);
    if (briefing.contains(document.activeElement)) $('atlas').focus({ preventScroll: true });
    briefing.hidden = true;
  }

  $('dismissTip').addEventListener('click', dismiss);
  return function showBriefing(team) {
    dismiss();
    const waterloo = team === 1;
    $('guidePortrait').src = waterloo ? '/goose.svg' : '/bear.svg';
    $('guideName').textContent = waterloo ? 'Waterloo Goose' : 'Oski the Bear';
    $('guideTip').textContent = (waterloo ? 'Honk!' : 'Go Bears!') +
      ' Tap neutral land to expand from our border. Capture a supply crate to build. Landmarks score extra!';
    briefing.hidden = false;
    timer = setTimeout(dismiss, 8000);
  };
}
