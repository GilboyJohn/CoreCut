// Temporary image surfaces on the site. Leave the actual images in the DOM
// with the authored dimensions, alt text and native lazy-loading behavior.
(() => {
  'use strict';
  function watch(image, target = image, attribute = 'data-loading-image') {
    if (image.complete) return;
    target.setAttribute(attribute, '');
    function settle() {
      image.removeEventListener('load', settle);
      image.removeEventListener('error', settle);
      target.removeAttribute(attribute);
    }
    image.addEventListener('load', settle);
    image.addEventListener('error', settle);
  }
  for (const image of document.querySelectorAll('main img[width]')) {
    if (Number(image.getAttribute('width')) > 64) watch(image);
  }
  // The homepage demo uses two contact sheets for the player, bin and
  // timeline. Watch the same two files once instead of polling each tile.
  const poster = document.querySelector('#scene img');
  if (poster) {
    watch(poster, document.body, 'data-loading-poster');
    const scenes = new Image();
    scenes.src = 'assets/scenes.webp';
    watch(scenes, document.body, 'data-loading-scenes');
  }
})();
