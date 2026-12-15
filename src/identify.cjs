window.addEventListener('DOMContentLoaded', () => {
  const args = new URLSearchParams(location.search)
  for (const key of ['n','label','dimensions']) {
    document.getElementById(key).textContent = args.get(key)
  }
})
