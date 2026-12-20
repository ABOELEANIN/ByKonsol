// Map pin markup shared by the flat map (globe.ts) and the 3D globe (world3d.ts).

export function pinPx(k: string, r?: number) {
  return k === 'S'
    ? r === 1
      ? 30
      : r === 2
        ? 25
        : r === 3
          ? 21
          : r === 4
            ? 18
            : 16
    : k === 'A'
      ? r === 1
        ? 26
        : 18
      : k === 'D'
        ? 20
        : k === 'B'
          ? 17
          : 15
}

export function pinHtml(st: { bg: string; svg: string }, k: string, r: number | undefined, shadow: string) {
  const s = pinPx(k, r),
    m = (18 - s) / 2,
    ic = Math.round(s * 0.56)
  return (
    '<span style="display:flex;align-items:center;justify-content:center;flex:0 0 auto;width:' +
    s +
    'px;height:' +
    s +
    'px;margin:' +
    m +
    'px 0 ' +
    m +
    'px ' +
    m +
    'px;border-radius:50%;background:' +
    st.bg +
    ';border:2px solid #fff;box-shadow:' +
    shadow +
    '">' +
    st.svg.replace('width="10" height="10"', 'width="' + ic + '" height="' + ic + '"') +
    '</span>'
  )
}

export function twinHtml(st: { bg: string; svg: string }, r: number | undefined, shadow: string) {
  const one = pinHtml(st, 'B', r, shadow),
    s = pinPx('B', r),
    m = (18 - s) / 2,
    mg = 'margin:' + m + 'px 0 ' + m + 'px ' + m + 'px'
  return (
    one.replace(mg, 'margin:' + m + 'px 0 ' + m + 'px ' + (5 - s) + 'px') +
    one
      .replace(mg, 'margin:' + m + 'px 0 ' + m + 'px 0')
      .replace('background:' + st.bg, 'background:#7F1D1D')
      .replace('<span style=', '<span data-nb="1" style=')
  )
}
