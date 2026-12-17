# Қолжазба: Atomic Spectroscopy шаблоны бойынша

| Файл | Мазмұны |
|---|---|
| `Manuscript_AtSpectrosc.docx` | Журнал форматындағы қолжазба (шаблон стильдері, жол нөмірлері, кестелер мен суретқол жазулары соңында) |
| `Manuscript_AtSpectrosc_with_figures.docx` | Сол мәтін, суреттері сипаттамалардың астында (тексеруге ыңғайлы) |
| `figures/Fig1–Fig6.jpg`, `GraphicalAbstract.jpg` | Бөлек жіберілетін суреттер (JPEG, 300 dpi, әрқайсысы < 2 МБ) |
| `results/eval_lab.json`, `eval_cam.json` | Қайта есептелген метрикалар (`python -m spectra_ai.eval_lab`, `eval_cam`) |
| `make_figures.py`, `build_manuscript.py` | Суреттер мен docx-ті қайта жасайтын скрипттер |

Қайта жасау (түбірден; torch, matplotlib, python-docx керек):

```bash
python paper/make_figures.py
python paper/build_manuscript.py path/to/Manuscript_Template_for_At.Spectrosc..docx
```

## Жариялар алдында авторлар тексеруі керек

- Сары түспен белгіленген өрістер: авторлардың дәрежесі/лауазымы (биографиядағы ғылыми қызығушылықтар жоба тақырыбынан болжанған, түзетіңіздер), толық емес әдебиет жазбалары (том, бет, DOI), NIST ASD нұсқасы мен күні.
- «No competing financial interest» мәлімдемесі шаблоннан алынған, растаңыздар.
- SuperLIBS кестесі мен v1/v2 нәтижелері README-дегі жазбадан алынған (Zenodo бұл ортадан қолжетімсіз болды, қайта есептелмеді).
- Нақты фото тек 2 дана: диагностика, статистика емес. Классикалық бейзлайнмен (шың іздеу, NNLS) салыстыру жоқ.
- Журналдың ресми Guidelines for Authors-ын (ЖИ қолдануды ашу талабы, сурет/реферат форматы) тексеріңіз.
