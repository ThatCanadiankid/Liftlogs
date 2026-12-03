/*
 * LLBody: Lift Log's own body map (no library). Front and back views, male and female, drawn in a rounded,
 * illustrated style: soft muscle shapes separated by thick dark outlines, arms out in an A-pose.
 *
 * Each shape is a short list of points in a 230 x 450 figure box (centre line x = 115), turned into a smooth closed
 * curve (Catmull-Rom). Shapes are drawn for the figure's left half (viewer's right) and mirrored, unless marked
 * central. Every muscle shape belongs to exactly one of the app's 19 muscles (data-m); structural parts (head, hair,
 * neck, hands, knees, feet) have no muscle and never light up. The female figure is the same drawing reshaped
 * (narrower shoulders and waist, wider hips), with its own chest and hair.
 *
 *   LLBody.svg(body)            markup for both views; body = 'male' | 'female'
 *   LLBody.paint(root, colors)  colors = { muscle: cssColor }; unlisted muscles go back to resting
 *   LLBody.shapes(body)         [{ view, muscle, side }] for tests and checks
 */
const LLBody = (() => {
  const W = 262, // figure box; the drawing's centre line is CX, shifted right by PAD inside the box
    PAD = 16,
    H = 450,
    CX = 115,
    GAP = 8,
    ARM = -8, // degrees the arms are swung out from the shoulder (A-pose)
    PIVOT = [158, 98],
    PUFF = 1.07; // muscles are drawn this much larger than their points, so neighbours sit close together

  // [muscle or '' for structural, points, options]. Points are for the viewer's right half unless c (central).
  // Options: c = central (drawn once), f = female only, m = male only.
  const FRONT = [
    [
      '',
      [
        [115, 10],
        [132, 16],
        [138, 36],
        [132, 58],
        [115, 66],
        [98, 58],
        [92, 36],
        [98, 16]
      ],
      { c: 1, k: 'head' }
    ],
    [
      '',
      [
        [104, 56],
        [126, 56],
        [128, 74],
        [115, 80],
        [102, 74]
      ],
      { c: 1, k: 'neck' }
    ],
    [
      'Traps',
      [
        [126, 62],
        [131, 74],
        [149, 82],
        [140, 86],
        [126, 82]
      ]
    ],
    [
      'Lateral Delt',
      [
        [150, 82],
        [161, 86],
        [168, 100],
        [168, 118],
        [162, 124],
        [157, 106]
      ]
    ],
    [
      'Front Delt',
      [
        [140, 86],
        [151, 84],
        [157, 104],
        [161, 124],
        [152, 118],
        [144, 102]
      ]
    ],
    [
      'Chest',
      [
        [118, 86],
        [139, 88],
        [149, 102],
        [151, 116],
        [142, 127],
        [127, 131],
        [118, 127]
      ],
      { m: 1 }
    ],
    [
      'Chest',
      [
        [118, 88],
        [138, 89],
        [149, 101],
        [152, 119],
        [145, 133],
        [129, 138],
        [119, 132]
      ],
      { f: 1 }
    ],
    [
      'Biceps',
      [
        [152, 122],
        [160, 116],
        [168, 128],
        [172, 152],
        [170, 172],
        [163, 174],
        [157, 152],
        [152, 134]
      ],
      { a: 1 }
    ],
    [
      'Triceps',
      [
        [166, 116],
        [172, 120],
        [178, 142],
        [178, 166],
        [174, 174],
        [172, 152],
        [168, 128]
      ],
      { a: 1 }
    ],
    [
      'Forearms',
      [
        [161, 180],
        [171, 178],
        [179, 200],
        [184, 228],
        [186, 246],
        [180, 248],
        [171, 222],
        [163, 198]
      ],
      { a: 1 }
    ],
    [
      'Forearms',
      [
        [173, 178],
        [181, 182],
        [188, 202],
        [192, 228],
        [192, 246],
        [188, 246],
        [184, 226],
        [177, 200]
      ],
      { a: 1 }
    ],
    [
      '',
      [
        [180, 252],
        [193, 250],
        [201, 262],
        [204, 282],
        [199, 292],
        [189, 290],
        [182, 276]
      ],
      { k: 'hand', a: 1 }
    ],
    [
      'Obliques',
      [
        [142, 132],
        [150, 134],
        [150, 140],
        [143, 139]
      ]
    ],
    [
      'Obliques',
      [
        [143, 143],
        [150, 145],
        [150, 151],
        [143, 150]
      ]
    ],
    [
      'Obliques',
      [
        [134, 136],
        [140, 136],
        [147, 156],
        [149, 176],
        [145, 198],
        [135, 202],
        [132, 176],
        [133, 152]
      ]
    ],
    [
      'Abs',
      [
        [117, 134],
        [129, 134],
        [131, 149],
        [117, 150]
      ]
    ],
    [
      'Abs',
      [
        [117, 154],
        [130, 154],
        [131, 169],
        [117, 170]
      ]
    ],
    [
      'Abs',
      [
        [117, 174],
        [130, 174],
        [130, 189],
        [117, 190]
      ]
    ],
    [
      'Abs',
      [
        [117, 194],
        [129, 194],
        [127, 214],
        [121, 226],
        [117, 228]
      ]
    ],
    [
      'Abductors',
      [
        [139, 202],
        [150, 200],
        [156, 212],
        [155, 236],
        [149, 244],
        [143, 226]
      ]
    ],
    [
      'Adductors',
      [
        [117, 216],
        [126, 214],
        [127, 240],
        [123, 262],
        [117, 266]
      ]
    ],
    [
      'Quads',
      [
        [129, 214],
        [140, 212],
        [145, 240],
        [145, 276],
        [141, 300],
        [133, 302],
        [128, 270],
        [126, 236]
      ]
    ],
    [
      'Quads',
      [
        [145, 236],
        [155, 230],
        [159, 252],
        [157, 286],
        [151, 306],
        [146, 300],
        [147, 268]
      ]
    ],
    [
      'Quads',
      [
        [118, 264],
        [126, 262],
        [132, 288],
        [132, 306],
        [124, 308],
        [118, 292]
      ]
    ],
    [
      '',
      [
        [125, 312],
        [140, 310],
        [144, 322],
        [135, 331],
        [124, 323]
      ],
      { k: 'knee' }
    ],
    [
      'Calves',
      [
        [141, 328],
        [149, 334],
        [151, 360],
        [145, 382],
        [141, 370],
        [140, 348]
      ]
    ],
    [
      'Calves',
      [
        [128, 332],
        [138, 332],
        [138, 362],
        [136, 398],
        [130, 400],
        [128, 370]
      ]
    ],
    [
      'Calves',
      [
        [117, 334],
        [126, 332],
        [126, 360],
        [122, 380],
        [117, 372]
      ]
    ],
    [
      '',
      [
        [124, 404],
        [138, 404],
        [143, 420],
        [147, 436],
        [124, 440],
        [119, 422]
      ],
      { k: 'foot' }
    ]
  ];
  const BACK = [
    [
      '',
      [
        [115, 10],
        [132, 16],
        [138, 36],
        [132, 58],
        [115, 66],
        [98, 58],
        [92, 36],
        [98, 16]
      ],
      { c: 1, k: 'head' }
    ],
    [
      '',
      [
        [106, 56],
        [124, 56],
        [125, 70],
        [115, 74],
        [105, 70]
      ],
      { c: 1, k: 'neck' }
    ],
    [
      'Traps',
      [
        [117, 62],
        [125, 62],
        [131, 74],
        [150, 84],
        [142, 91],
        [125, 93],
        [117, 98]
      ]
    ],
    [
      'Upper Back',
      [
        [117, 102],
        [126, 97],
        [140, 98],
        [137, 120],
        [127, 140],
        [117, 150]
      ]
    ],
    [
      'Rear Delt',
      [
        [146, 87],
        [160, 89],
        [168, 101],
        [168, 117],
        [161, 119],
        [151, 105]
      ]
    ],
    [
      'Lats',
      [
        [128, 142],
        [139, 122],
        [150, 120],
        [153, 140],
        [147, 166],
        [135, 188],
        [127, 186],
        [126, 160]
      ]
    ],
    [
      'Lower Back',
      [
        [117, 154],
        [124, 150],
        [128, 176],
        [126, 200],
        [117, 204]
      ]
    ],
    [
      'Obliques',
      [
        [149, 170],
        [153, 186],
        [148, 198],
        [139, 196],
        [143, 184]
      ]
    ],
    [
      'Triceps',
      [
        [154, 112],
        [165, 110],
        [176, 130],
        [179, 160],
        [175, 173],
        [166, 171],
        [160, 148],
        [155, 128]
      ],
      { a: 1 }
    ],
    [
      'Forearms',
      [
        [163, 180],
        [173, 178],
        [181, 200],
        [186, 228],
        [188, 246],
        [181, 248],
        [172, 222],
        [165, 198]
      ],
      { a: 1 }
    ],
    [
      'Forearms',
      [
        [175, 178],
        [182, 182],
        [189, 202],
        [193, 228],
        [193, 246],
        [189, 246],
        [185, 226],
        [179, 200]
      ],
      { a: 1 }
    ],
    [
      '',
      [
        [180, 252],
        [193, 250],
        [201, 262],
        [204, 282],
        [199, 292],
        [189, 290],
        [182, 276]
      ],
      { k: 'hand', a: 1 }
    ],
    [
      'Glutes',
      [
        [131, 198],
        [148, 197],
        [155, 210],
        [147, 221],
        [133, 212]
      ]
    ],
    [
      'Glutes',
      [
        [117, 214],
        [136, 207],
        [152, 219],
        [155, 244],
        [141, 257],
        [122, 255],
        [117, 242]
      ]
    ],
    [
      'Adductors',
      [
        [117, 260],
        [121, 263],
        [122, 290],
        [117, 296]
      ]
    ],
    [
      'Hamstrings',
      [
        [125, 260],
        [136, 261],
        [138, 292],
        [134, 314],
        [126, 312],
        [124, 290]
      ]
    ],
    [
      'Hamstrings',
      [
        [139, 259],
        [151, 255],
        [157, 280],
        [151, 312],
        [142, 314],
        [140, 290]
      ]
    ],
    [
      '',
      [
        [124, 316],
        [143, 316],
        [145, 324],
        [124, 324]
      ],
      { k: 'knee' }
    ],
    [
      'Calves',
      [
        [131, 328],
        [147, 327],
        [151, 350],
        [145, 370],
        [135, 366],
        [131, 347]
      ]
    ],
    [
      'Calves',
      [
        [117, 330],
        [129, 328],
        [130, 352],
        [126, 372],
        [117, 368]
      ]
    ],
    [
      'Calves',
      [
        [121, 374],
        [143, 372],
        [141, 396],
        [124, 398]
      ]
    ],
    [
      '',
      [
        [123, 402],
        [139, 402],
        [143, 420],
        [146, 434],
        [124, 438],
        [119, 420]
      ],
      { k: 'foot' }
    ]
  ];
  // Hair, female only: behind the head in front view, over it in back view.
  const HAIR_FRONT = [
    [115, 4],
    [138, 10],
    [146, 34],
    [146, 70],
    [136, 80],
    [128, 60],
    [132, 30],
    [115, 20],
    [98, 30],
    [102, 60],
    [94, 80],
    [84, 70],
    [84, 34],
    [92, 10]
  ];
  const HAIR_BACK = [
    [115, 4],
    [138, 10],
    [146, 34],
    [148, 74],
    [134, 84],
    [115, 86],
    [96, 84],
    [82, 74],
    [84, 34],
    [92, 10]
  ];

  // Female proportions: scale distance from the centre line by height (shoulders and waist in, hips out).
  const BANDS = [
    [0, 1],
    [60, 1],
    [80, 0.92],
    [130, 0.92],
    [160, 0.86],
    [185, 0.9],
    [205, 1.05],
    [250, 1.06],
    [300, 1],
    [450, 1]
  ];
  function k(y) {
    for (let i = 1; i < BANDS.length; i++)
      if (y <= BANDS[i][0]) {
        const [y0, a] = BANDS[i - 1],
          [y1, b] = BANDS[i];
        return a + ((b - a) * (y - y0)) / (y1 - y0);
      }
    return 1;
  }
  const warp = pts => pts.map(([x, y]) => [CX + (x - CX) * k(y), y]);
  const swing = pts => {
    const t = (ARM * Math.PI) / 180,
      [px, py] = PIVOT;
    return pts.map(([x, y]) => [
      px + (x - px) * Math.cos(t) - (y - py) * Math.sin(t),
      py + (x - px) * Math.sin(t) + (y - py) * Math.cos(t)
    ]);
  };
  const puff = (pts, f) => {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length,
      cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return pts.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]);
  };
  const mirror = pts => pts.map(([x, y]) => [2 * CX - x, y]);
  const r1 = n => Math.round(n * 10) / 10;
  /* Closed Catmull-Rom spline through the points, as cubic Beziers. */
  function curve(p) {
    const n = p.length,
      P = i => p[(i + n) % n];
    let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
    for (let i = 0; i < n; i++) {
      const [a, b, c, e] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      d += `C${r1(b[0] + (c[0] - a[0]) / 6)} ${r1(b[1] + (c[1] - a[1]) / 6)} ${r1(c[0] - (e[0] - b[0]) / 6)} ${r1(c[1] - (e[1] - b[1]) / 6)} ${r1(c[0])} ${r1(c[1])}`;
    }
    return d + 'Z';
  }
  function parts(view, body) {
    const female = body === 'female',
      out = [];
    for (const [m, pts, o = {}] of view === 'front' ? FRONT : BACK) {
      if ((o.f && !female) || (o.m && female)) continue;
      let p = o.a ? swing(pts) : pts;
      if (female) p = warp(p);
      p = puff(p, PUFF);
      out.push({ m, k: o.k, side: o.c ? 'c' : 'l', p });
      if (!o.c) out.push({ m, k: o.k, side: 'r', p: mirror(p) });
    }
    return out;
  }
  function figure(view, body, ox, nolabel) {
    const ps = parts(view, body),
      female = body === 'female';
    const hair = female ? curve(view === 'front' ? HAIR_FRONT : HAIR_BACK) : '';
    const under =
      (hair && view === 'front' ? `<path class="bo" d="${hair}"/>` : '') +
      ps.map(s => `<path class="bo" d="${curve(s.p)}"/>`).join('');
    const top = ps
      .map(s =>
        s.m
          ? `<path class="ms" data-m="${s.m}" data-side="${s.side}" d="${curve(s.p)}"/>`
          : `<path class="st ${s.k}" d="${curve(s.p)}"/>`
      )
      .join('');
    const hairTop = hair ? `<path class="st hair${view === 'front' ? ' behind' : ''}" d="${hair}"/>` : '';
    return `<g class="fig ${view}" transform="translate(${ox + PAD} 0)">${under}${view === 'front' ? hairTop : ''}${top}${view === 'back' ? hairTop : ''}${nolabel ? '' : `<text x="${CX}" y="${H + 20}" text-anchor="middle" class="lb">${view === 'front' ? 'Front' : 'Back'}</text>`}</g>`;
  }
  return {
    W: 2 * W + GAP,
    H: H + 28,
    /* only: 'front' for a single front view (the body-type preview) */
    svg: (body, only) =>
      only === 'front'
        ? `<svg class="body" viewBox="0 0 ${W} ${H}" aria-hidden="true">${figure('front', body, 0, true)}</svg>`
        : `<svg class="body ${body === 'female' ? 'female' : 'male'}" viewBox="0 0 ${2 * W + GAP} ${H + 28}" role="img" aria-label="Muscle map, front and back">${figure('front', body, 0)}${figure('back', body, W + GAP)}</svg>`,
    paint(root, colors) {
      root.querySelectorAll('.ms').forEach(el => {
        const c = colors[el.dataset.m];
        el.style.fill = c || '';
        el.classList.toggle('on', !!c);
      });
    },
    shapes: body =>
      ['front', 'back'].flatMap(v =>
        parts(v, body)
          .filter(s => s.m)
          .map(s => ({ view: v, muscle: s.m, side: s.side }))
      )
  };
})();
