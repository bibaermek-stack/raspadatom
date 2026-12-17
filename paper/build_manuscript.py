"""Atomic Spectroscopy шаблоны бойынша қолжазбаны жинау.

Іске қосу (репо түбірінен, python-docx керек):
    python paper/build_manuscript.py [шаблон.docx]

Шаблон: ресми «Manuscript Template for At. Spectrosc.» (стильдері мен бет параметрлері сол күйінде қолданылады).
Нәтиже:
    paper/Manuscript_AtSpectrosc.docx             журнал талабы бойынша (суреттер бөлек файл)
    paper/Manuscript_AtSpectrosc_with_figures.docx  тексеруге ыңғайлы: суреттер сипаттамалардың астына қойылған
Сандардың барлығы README.md, paper/results/*.json және paper/make_figures.py-дан алынған.
"""
from __future__ import annotations

import copy
import re
import sys
from pathlib import Path

import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.shared import Inches, Pt

ROOT = Path(__file__).resolve().parent.parent
PAPER = ROOT / "paper"
TEMPLATE = Path(sys.argv[1]) if len(sys.argv) > 1 else next(Path("/root/.claude/uploads").rglob("*Manuscript_Template*.docx"))

# ------------------------------------------------------------------ әдебиеттер (бірінші аталу ретімен нөмірленеді)
HL = lambda s: f"<hl>{s}</hl>"  # noqa: E731 — аяқталмаған өріс: сары түспен белгіленеді
REFS = {
    "cremers": "D. A. Cremers and L. J. Radziemski, <i>Handbook of Laser-Induced Breakdown Spectroscopy</i>, John Wiley & Sons, Chichester, 2nd edn, 2013.",
    "hahn1": "D. W. Hahn and N. Omenetto, Appl. Spectrosc., 2010, 64, 335A-366A.",
    "hahn2": "D. W. Hahn and N. Omenetto, Appl. Spectrosc., 2012, 66, 347-419.",
    "nist": "A. Kramida, Yu. Ralchenko, J. Reader and NIST ASD Team, <i>NIST Atomic Spectra Database</i> (" + HL("version and access date") + "), National Institute of Standards and Technology, Gaithersburg, MD, https://physics.nist.gov/asd.",
    "aragon": "C. Aragón and J. A. Aguilera, Spectrochim. Acta, Part B, 2008, 63, 893-916.",
    "tognoni": "E. Tognoni, G. Cristoforetti, S. Legnaioli and V. Palleschi, Spectrochim. Acta, Part B, 2010, 65, 1-14.",
    "cristo": "G. Cristoforetti, A. De Giacomo, M. Dell'Aglio, S. Legnaioli, E. Tognoni, V. Palleschi and N. Omenetto, Spectrochim. Acta, Part B, 2010, 65, 86-95.",
    "dzhang": "D. Zhang " + HL("et al.") + ", Appl. Spectrosc. Rev., 2020, " + HL("vol., pages") + ".",
    "czhang": "C. Zhang " + HL("et al.") + ", Artif. Intell. Rev., 2023, " + HL("vol., pages") + ".",
    "hao": "Z. Hao " + HL("et al.") + ", Front. Phys., 2024, " + HL("vol., pages") + ".",
    "brunn": "L. Brunnbauer " + HL("et al.") + ", TrAC, Trends Anal. Chem., 2022, " + HL("vol., pages") + ".",
    "dehbo": "P. Dehbozorgi " + HL("et al.") + ", Analysis & Sensing, 2025, " + HL("vol., pages") + ".",
    "duponchel": "L. Duponchel, Spectrochim. Acta, Part B, 2026, " + HL("vol., pages") + ".",
    "vrabel": "J. Vrábel " + HL("et al.") + ", Spectrochim. Acta, Part B, 2020, " + HL("vol., article no") + ".",
    "kepes": "E. Képeš " + HL("et al.") + ", Sci. Data, 2020, 7, 53. https://doi.org/10.1038/s41597-020-0396-8",
    "tobin": "J. Tobin, R. Fong, A. Ray, J. Schneider, W. Zaremba and P. Abbeel, <i>Proc. IEEE/RSJ Int. Conf. Intell. Robots Syst.</i>, 2017, 23-30. https://doi.org/10.1109/IROS.2017.8202133",
    "walidain": "B. Walidain " + HL("et al.") + ", IOP Conf. Ser.: Earth Environ. Sci., 2026, " + HL("vol., article no") + ".",
    "vaswani": "A. Vaswani, N. Shazeer, N. Parmar, J. Uszkoreit, L. Jones, A. N. Gomez, Ł. Kaiser and I. Polosukhin, <i>Adv. Neural Inf. Process. Syst.</i>, 2017, 30, 5998-6008.",
    "peck": "E. R. Peck and K. Reeder, J. Opt. Soc. Am., 1972, 62, 958-962. https://doi.org/10.1364/JOSA.62.000958",
    "tch": "P. Thompson, D. E. Cox and J. B. Hastings, J. Appl. Crystallogr., 1987, 20, 79-83. https://doi.org/10.1107/S0021889887087090",
    "ioffe": "S. Ioffe and C. Szegedy, <i>Proc. 32nd Int. Conf. Mach. Learn.</i>, 2015, PMLR 37, 448-456.",
    "gelu": "D. Hendrycks and K. Gimpel, <i>arXiv</i>, 2016, 1606.08415.",
    "xiong": "R. Xiong, Y. Yang, D. He, K. Zheng, S. Zheng, C. Xing, H. Zhang, Y. Lan, L. Wang and T.-Y. Liu, <i>Proc. 37th Int. Conf. Mach. Learn.</i>, 2020, PMLR 119, 10524-10533.",
    "adamw": "I. Loshchilov and F. Hutter, <i>Proc. Int. Conf. Learn. Represent.</i>, 2019, arXiv:1711.05101.",
    "onecycle": "L. N. Smith and N. Topin, <i>arXiv</i>, 2017, 1708.07120.",
    "efron": "B. Efron, Ann. Stat., 1979, 7, 1-26. https://doi.org/10.1214/aos/1176344552",
    "guo": "C. Guo, G. Pleiss, Y. Sun and K. Q. Weinberger, <i>Proc. 34th Int. Conf. Mach. Learn.</i>, 2017, PMLR 70, 1321-1330.",
    "lepore_data": "K. H. Lepore " + HL("et al.") + ", <i>Mount Holyoke College Laser Induced Breakdown Spectra; SuperLIBS 10K; Earth and vacuum atmospheres</i>, Zenodo, 2023. https://doi.org/10.5281/zenodo.10287455",
    "lepore_inst": "K. H. Lepore " + HL("et al.") + ", <i>SuperLIBS: A High-Capacity Laser-Induced Breakdown Spectroscopy System Analogous to SuperCam Mars 2020</i>, Lunar and Planetary Science Conference, 2018, " + HL("abstract no") + ".",
    "lepore_grl": "K. H. Lepore " + HL("et al.") + ", Geophys. Res. Lett., 2023, " + HL("vol., article no") + ".",
    "airpls": "Z.-M. Zhang, S. Chen and Y.-Z. Liang, Analyst, 2010, 135, 1138-1146. https://doi.org/10.1039/B922045C",
    "cahill": "G. A. Cahill, Phys. Educ., 2024, " + HL("vol., article no") + ".",
    "ju": "Y.-G. Ju, Phys. Educ., 2020, " + HL("vol., article no") + ".",
    "jaru": "U. Jarujareet " + HL("et al.") + ", J. Chem. Educ., 2023, " + HL("vol., pages") + ".",
    "edwards": "P. S. Edwards " + HL("et al.") + ", Sci. Rep., 2017, " + HL("vol., article no") + ".",
    "zaereth": "Zaereth, <i>Helical fluorescent lamp spectrum by diffraction grating</i>, Wikimedia Commons, CC BY-SA, https://commons.wikimedia.org/wiki/File:Helical_fluorescent_lamp_spectrum_by_diffraction_grating.JPG.",
    "jynto": "Jynto, <i>Fluorescent Spectrum 1</i>, Flickr, CC BY, https://live.staticflickr.com/3927/15265535010_dc01c2559a_b.jpg.",
}
ORDER: list[str] = []


def cite_numbers(keys: list[str]) -> str:
    nums = []
    for k in keys:
        if k not in REFS:
            raise KeyError(k)
        if k not in ORDER:
            ORDER.append(k)
        nums.append(ORDER.index(k) + 1)
    nums = sorted(set(nums))
    out, i = [], 0
    while i < len(nums):
        j = i
        while j + 1 < len(nums) and nums[j + 1] == nums[j] + 1:
            j += 1
        out.append(str(nums[i]) if i == j else (f"{nums[i]},{nums[j]}" if j == i + 1 else f"{nums[i]}-{nums[j]}"))
        i = j + 1
    return ",".join(out)


# ------------------------------------------------------------------ мәтін
TITLE = ("Compact CNN\u2013Transformer Identification of Atomic Species in Emission Spectra: "
         "Physics-Based Synthetic Training, Evaluation on Real LIBS Data, and a Grating-Camera Pipeline")
AUTHORS = "Beibarys Yermekuly and Almagul Ualikhan"
AFFIL = "Khoja Akhmet Yassawi University, Turkistan, Kazakhstan"
EMAIL = "Email addresses: ermekuly.beibarys2025@ayu.edu.kz, almagul.ualikhan@ayu.edu.kz"

ABSTRACT = (
    "Deciding which elements are present in an atomic emission spectrum is routine for experts but difficult to automate "
    "because labelled spectra are scarce. We trained a compact one-dimensional CNN\u2013Transformer (81\u2009790 parameters) entirely on synthetic spectra built "
    "from NIST Atomic Spectra Database line lists (29 species, 5170 lines) with Boltzmann intensities, pseudo-Voigt profiles, noise, "
    "baseline drift and calibration offsets. The network returns species probabilities and the plasma temperature. On 4000 independent "
    "synthetic spectra of 1\u20133 species it reached a micro-averaged F1 of 0.988 (95 % CI 0.986\u20130.990), a fully correct mixture in 95.3 % of spectra and a "
    "temperature error of 585 K; extending the training mixtures to 1\u20138 species raised F1 for six-species mixtures from 0.84 to 0.96. "
    "On 2503 real LIBS spectra of geological pellets that were not used for training, the model detected Si, Mg, Ca, Na and Fe in at least 87 % of the "
    "spectra whose oxide content exceeded 1 wt %, but it almost never detected K and Ti (\u2264 2 %) and found Al in only 23 %, and it reported Hg I, which cannot be in "
    "the pellets, in 28.6 % of the spectra. Synthetic F1 therefore does not predict real-data accuracy. A second model for 380\u2013780 nm spectra from a "
    "diffraction grating and a camera, with a fluorescent-lamp source class, reached F1 = 0.76 on synthetic camera spectra; only two real photographs "
    "were available, so this part is a diagnostic demonstration, not a validation. We identify the use of NIST relative intensities instead of "
    "computed line strengths as a measured cause of the K failure and outline the next steps."
)

# (тип, мазмұн) тізімі: h — тақырып, p — абзац, rp — қою run-in тақырыбы бар абзац, eq — формула
BODY: list[tuple] = [
    ("h", "INTRODUCTION"),
    ("p", "Atomic emission spectroscopy identifies elements from the wavelengths of their spectral lines. In laser-induced breakdown spectroscopy (LIBS) "
          "a laser pulse creates a transient plasma whose emission, recorded by one or several spectrometers, contains lines of every element in the "
          "ablated volume.{c:cremers,hahn1,hahn2} The standard qualitative workflow is manual: an analyst compares peak positions with a line database such as the "
          "NIST Atomic Spectra Database (ASD){c:nist} and judges which assignments are credible given relative intensities, resolution and possible interferences. "
          "This is slow, subjective and hard to reproduce for spectra with dozens of overlapping lines."),
    ("p", "Machine learning has been applied to LIBS for two decades, and several recent reviews summarise classification, regression and deep-learning "
          "approaches.{c:dzhang,czhang,hao,brunn,dehbo} Most published models are trained and tested on spectra from one instrument and a limited set of samples. "
          "How such models should be validated is the subject of recent critical discussion.{c:duponchel} Public benchmark datasets exist for sample classification,{c:kepes,vrabel} "
          "but labelled spectra for element identification in arbitrary mixtures are scarce: each spectrum would need an expert assignment, and the "
          "plasma temperature, resolution and calibration differ between instruments."),
    ("p", "A way around the data shortage is to train on simulated spectra whose randomised nuisance parameters are broad enough that real spectra look like one more "
          "random draw, an idea known as domain randomisation in robotics.{c:tobin} For LIBS, a simulation-trained Informer network has recently been "
          "reported for LIBS.{c:walidain} To our knowledge, a quantitative account of where such models fail on real spectra of known "
          "composition is still missing."),
    ("p", "A second, separate route to atomic spectra is the low-cost grating spectrometer built from a webcam or smartphone camera, widely used in teaching and "
          "increasingly in measurement.{c:cahill,ju,jaru,edwards} Its spectra have wide lines, uncertain wavelength calibration and a camera-specific sensitivity "
          "curve, which makes line-by-line identification harder than in a laboratory instrument."),
    ("p", "This work asks how far a small, fully synthetic training scheme can go for both settings, and reports honestly where it stops. The contributions are: "
          "(i) a physics-based spectrum generator built from NIST line data and a compact CNN\u2013Transformer that outputs species and temperature, with its training "
          "distribution progressively widened from 1\u20133 to 1\u20138 species; (ii) an evaluation with bootstrap confidence intervals on synthetic data and, separately, on 2503 "
          "real LIBS spectra with known oxide composition that were never used for training, including the failures; and (iii) a grating-camera pipeline "
          "(band finding, colour-checked calibration, classification and line-match confirmation) with a dedicated model, evaluated on synthetic camera spectra and "
          "on two real photographs as a diagnostic."),
    ("h", "EXPERIMENTAL"),
    ("rp", "Spectral line database.", "Line lists were obtained from the NIST ASD{c:nist} for 29 species: 27 neutral atoms (H, He, Li, C, N, O, Ne, Na, Mg, Al, Si, Ar, K, Ca, Ti, "
           "Cr, Mn, Fe, Ni, Cu, Zn, Sr, Kr, Cd, Xe, Ba, Hg) and the ions Mg II and Ca II. "
           "At most 400 lines were kept per species (seven species reach this limit), 5170 lines in total. Lines were retained only if E<sub>i</sub> < E<sub>k</sub> < E<sub>ion</sub>, "
           "which removes transitions from autoionising levels that are not seen in ordinary plasmas (298 of the 400 lines returned for Cu I were of this kind), and if "
           "|E<sub>k</sub> \u2212 E<sub>i</sub> \u2212 hc/\u03bb<sub>vac</sub>| < 0.01 eV, as a check of energy conservation. Wavelengths were converted to standard air with the Peck\u2013Reeder "
           "dispersion formula;{c:peck} for example, Na D<sub>2</sub> is at 588.995 nm and H\u03b1 at 656.279 nm."),
    ("rp", "Synthetic spectrum generator.", "Each training spectrum is a mixture of <i>k</i> species drawn without replacement. For line <i>i</i> of species <i>s</i> the "
           "temperature-dependent strength is"),
    ("eq", "eq1", 1),
    ("p", "where Rel is the NIST relative intensity, E<sub>k</sub> the upper-level energy, <i>k</i><sub>B</sub> the Boltzmann constant, <i>T</i> the excitation temperature "
          "(uniform on 4000\u201315\u2009000 K) and <i>T</i><sub>ref</sub> = 10\u2009000 K the conventional temperature to which NIST Rel is referred. Strengths of "
          "one species are scaled so that its strongest line has a relative amplitude <i>c</i><sub>s</sub> drawn log-uniformly from 0.1 to 1. Lines are placed on a "
          "2048-point grid from 200 to 900 nm (0.34 nm step) by linear interpolation and convolved with a pseudo-Voigt kernel,{c:tch}"),
    ("eq", "eq2", 2),
    ("p", "with <i>w</i> the instrumental width (uniform on 0.6\u20133 nm), mixing <i>\u03b7</i> uniform on [0, 1], \u03c3 = <i>w</i>/2.3548 and \u03b3 = <i>w</i>/2. A "
          "wavelength offset (normal, SD 0.3 nm), a quadratic baseline, signal-dependent shot noise and Gaussian read noise (SD uniform on 0.002\u20130.03 of the maximum) "
          "are added, and the spectrum is normalised to a maximum of one. A new set of spectra is generated in every training epoch. The label of a spectrum is "
          "the set of all species used to build it, however weak their lines turn out; the temperature label is <i>T</i> scaled to [0, 1]. The "
          "camera generator is described below, and the parameters of both generators are summarised in Table 1."),
    ("rp", "Network.", "The model (Fig. 2) feeds the spectrum <i>I</i> and \u221a<i>I</i> as two channels (the square root lifts weak lines above the noise) to two "
           "convolution blocks (Conv1D, batch normalisation,{c:ioffe} GELU{c:gelu} and max-pooling by 4; kernel 7 with 32 channels, then kernel 5 with 64 channels), "
           "which turns 2048 points into 128 tokens of dimension 64. After adding sinusoidal position codes, two pre-layer-normalisation Transformer encoder "
           "layers{c:vaswani,xiong} (4 heads, feed-forward width 128, dropout 0.1) mix information across the spectrum, for example a line pair at two "
           "well-separated wavelengths. Mean and max pooling over tokens give a 128-dimensional vector for two linear heads: 29 sigmoid outputs for species "
           "and one output for the normalised temperature. The model has 81\u2009790 trainable parameters. A species is reported when its probability exceeds 0.5."),
    ("rp", "Training.", "The loss is"),
    ("eq", "eq3", 3),
    ("p", "where <i>y</i><sub>c</sub> are the species labels, <i>p</i><sub>c</sub> the predicted probabilities, <i>C</i> the number of species and <i>w</i><sub>T</sub> = 5 "
          "(laboratory model) or 2 (camera model). Optimisation used AdamW{c:adamw} (learning rate 2\u00d710<sup>\u22123</sup>, weight decay 10<sup>\u22122</sup>) with a one-cycle "
          "schedule,{c:onecycle} batch size 64 and gradient-norm clipping at 1. Three versions of the laboratory model were produced by continued training: v1 (initial "
          "model, mixtures of 1\u20133 species), v2 (6 more epochs of 12\u2009000 spectra, still 1\u20133 species) and v3 (20 more epochs of 20\u2009000 spectra per epoch, "
          "mixtures of 1\u20138 species, a different random stream). Only the v3 weights are kept in the repository; v1 and v2 results come from the project's run log "
          "and were not re-computed for this paper."),
    ("rp", "Evaluation on synthetic data.", "The test set consists of 4000 new spectra (random seed 20261116, 1\u20133 species) that share neither seed nor "
           "epoch stream with training (seeds 1 and 2) or validation (seed 999). A stress test uses 2400 further spectra with 1\u20138 species. We report micro-averaged precision, "
           "recall and F1 over all species labels, the fraction of spectra for which the whole label vector is correct (\u201cexact match\u201d) and the mean absolute "
           "temperature error (MAE). Confidence intervals are 2.5\u201397.5 percentiles of 2000 bootstrap resamples of spectra;{c:efron} paired differences between "
           "models use the same resamples. Calibration of the probabilities is summarised by the expected calibration error (ECE){c:guo}"),
    ("eq", "eq4", 4),
    ("p", "with <i>M</i> = 15 equal-width bins <i>B</i><sub>m</sub>, observed frequency <i>a</i><sub>m</sub> and mean predicted probability <i>p\u0304</i><sub>m</sub>, and by the Brier score. "
          "All synthetic numbers are in-distribution: test spectra come from the same generator as the training spectra."),
    ("rp", "Real LIBS data.", "Real spectra came from the SuperLIBS 10K collection of Mount Holyoke College{c:lepore_data,lepore_inst} (Earth atmosphere, "
           "2.4 mJ laser pulse): 2503 spectra of pressed geological reference pellets with known mass fractions of SiO<sub>2</sub>, TiO<sub>2</sub>, Al<sub>2</sub>O<sub>3</sub>, "
           "Fe<sub>2</sub>O<sub>3</sub>, MgO, CaO, Na<sub>2</sub>O and K<sub>2</sub>O. The data were provided with baseline removal (airPLS){c:airpls} and normalisation by the "
           "dataset authors. For the model, each spectrum was averaged onto the 2048-point grid, the two spectrometer gaps (351\u2013370 and 479\u2013508 nm) were set to zero, "
           "a Gaussian of 1.3 nm FWHM was applied (the middle of the training width range) and the maximum was set to one. The smoothing was chosen from a synthetic test in which "
           "NIST lines were rendered on the instrument's own channel grid, not from real labels. The model was never trained on these spectra, so all of them serve as test data."),
    ("p", "Because the pellets contain on average 6.4 oxides above 1 wt %, and resonance lines of major elements remain visible at 0.1 wt %, a rule such as "
          "\u201c\u2265 1 wt % means present, everything else absent\u201d cannot define false positives, and F1 is not reported. Two cleaner quantities are used: (1) the "
          "<i>detection frequency</i> of each of the eight major elements in spectra whose oxide content is at least 1 wt %, and (2) the <i>false-alarm frequency</i> for "
          "species that cannot be in a pellet (He, Ne, Kr, Xe, Hg and Cd; Ar, N, O, H and C are excluded because air and moisture can supply them). "
          "Full disclosure of what was tuned: v2 was measured on these data, with and without smoothing, before v3 existed; v3 was measured once with the processing above, and "
          "nothing was tuned on its result; only the decision to train on up to eight species was made after seeing that the pellets are multi-element."),
    ("rp", "Camera model and pipeline.", "For spectra from a diffraction grating and a camera, a separate generator covers 380\u2013780 nm on 1024 points (64 tokens) with "
           "28 atomic species (Ca II has no usable line above 380 nm) and one non-atomic source class, a compact fluorescent lamp (CFL), whose spectrum consists of Hg I lines and "
           "Eu<sup>3+</sup>/Tb<sup>3+</sup> phosphor lines. In addition to the lab generator it randomises line width (1.5\u201310 nm; 20 % of spectra 8\u201328 nm to mimic saturated, defocused "
           "lines), calibration error (offset, scale and a quadratic term), a smooth camera sensitivity curve, saturation and blooming, continuum background, foreign lines, "
           "a log-normal deviation of each line from NIST relative intensity, and spectra with no atomic species (incandescent lamp or LED). A species label is set only if its "
           "own strongest peak reaches at least 5 % of full scale and 3 \u03c3 above the noise. The model was trained with the same architecture and fine-tuned for 8 epochs "
           "after the generator was revised in the light of one real photograph (v3); results on that photograph are therefore not independent."),
    ("p", "The browser pipeline (JavaScript port of the model; logit differences to PyTorch \u2264 2.5\u00d710<sup>\u22125</sup> on test vectors) proceeds as follows: "
          "the spectral band is found by principal-component analysis of a chromaticity map or drawn manually as a region of interest (ROI); the sRGB image is converted to linear light and "
          "averaged along the band with background subtraction; pixels are mapped to wavelength using the lines of a CFL (Hg 435.8 nm, Tb 487.7 nm, Tb/Hg 544.5 nm, Hg 577/579 nm, "
          "Eu 593, 611.6, 650, 690 and 700 nm), where each assignment must agree with the colour of the peak (so that a saturated green line cannot be taken for 435.8 nm), "
          "with a linear fit and a quadratic term when at least five lines are matched; the profile is resampled to the model grid; the model proposes species; and a "
          "<i>line-match confirmation</i> marks a proposed species as confirmed if its main NIST lines are present in the measured profile. A continuum gate suppresses "
          "species output for spectra without narrow peaks."),
    ("p", "Two real photographs were used (Zaereth, a spiral CFL seen through a grating, 3072\u00d72304 pixels, CC BY-SA;{c:zaereth} Jynto, fluorescent light on a CD, "
          "1024\u00d7768 pixels, CC BY{c:jynto}). They are not redistributed with this work. In addition, 400 \u201cvirtual photographs\u201d were rendered by a camera simulator "
          "(grating angle, curvature, vignetting, zero-order glare, ambient light, noise, RGB response, IR filter, saturation). The simulator and the training generator share assumptions, so "
          "virtual-photo results test that the pipeline is wired correctly, not how a real camera behaves."),
    ("h", "RESULTS AND DISCUSSION"),
    ("rp", "Laboratory model on synthetic spectra.", "Examples of the generated spectra and of the NIST line data they come from are shown in Fig. 1. "
           "On the 4000-spectrum test set (1\u20133 species) the final model (v3) reached a micro-F1 of 0.988 (95 % CI 0.986\u20130.990; precision 0.987, recall 0.988), "
           "an exact match in 95.3 % of spectra (94.6\u201395.9 %) and a temperature MAE of 585 K (566\u2013603 K), against 2706 K for always predicting the mean temperature (Table 2). "
           "Per-species F1 ranged from 0.962 (Sr I) to 1.000 (Al I) (Fig. 3b). F1 was 0.995, 0.992 and 0.983 for one, two and three species, and exact match fell from 99.1 % to "
           "96.8 % and 90.4 %, as expected when more labels must be right at once. The probabilities were well calibrated on this synthetic test (ECE 0.004, Brier score 0.0015; Fig. 3c), "
           "although the intermediate probability bins of the reliability curve hold few predictions and are noisy."),
    ("p", "The three versions differ little where they were trained. Going from v1 to v2 changed F1 by +0.0013 (paired 95 % CI 0.0001 to 0.0025), and the exact-match and "
          "temperature intervals contain zero, so this is within noise. Going from v2 to v3 changed F1 by +0.012 (0.0097 to 0.0143) and exact match by +4.2 points (3.4 to 5.1), "
          "with no change in temperature error. The v3 gain mixes two effects, the wider mixture distribution and 20 more epochs; no control trained for 20 more epochs on "
          "1\u20133 species exists, so the contribution of each is not separated. The temperature error is also not improved by any step: the 585 K floor presumably reflects the weak "
          "temperature dependence of many lines at the lowest widths and the noise, and was not investigated further."),
    ("rp", "Mixtures beyond the training distribution.", "Real LIBS targets such as rocks contain many elements, so the stress test of Table 3 and Fig. 3a matters more than "
           "the headline number. A model trained on 1\u20133 species (v2) loses recall quickly as the number of species grows: from 0.94 at three species to 0.62 at eight, while its "
           "precision remains near 0.98, so it does not invent species but misses them. Training on 1\u20138 species (v3) keeps F1 at 0.95 for eight species (recall 0.92) and raises the "
           "exact-match rate for eight species from 0.3 % to 48 %. The price is a small loss of precision for single-species spectra (0.996 to 0.981 in the project log), because "
           "the model now more readily adds a second species. This is an in-distribution test for v3 and an out-of-distribution test for v2."),
    ("rp", "Real LIBS spectra.", "Table 4 and Fig. 5 show what happens on real spectra. The v3 model detected Si (100 %), Mg (99.9 %), Ca (99.7 %) and Na (100 %) in practically all spectra "
           "whose oxide content exceeded 1 wt %, and Fe in 87 %, against 98 %, 88 %, 94 %, 100 % and 0.1 % for v2. Micro-averaged over the eight elements, recall rose from 0.50 to "
           "0.69, which agrees with the synthetic stress test in direction: v2 misses half of a multi-element mixture, v3 about a third. But three elements are essentially "
           "not detected (Ti 0 %, K 1.5 %) or only partly (Al 23 %), and Hg I, which cannot be in the pellets, was reported in 28.6 % of the spectra (v2: 48.3 %). The other test species "
           "He, Ne, Kr, Xe and Cd were reported in at most 0.04 % of the spectra. The synthetic ECE of 0.004 therefore says nothing about the reliability of the probabilities on real "
           "data: a probability above 0.5 for Hg I is wrong in every case in which it occurs."),
    ("p", "Part of the K failure has a measurable cause. The NIST relative intensities of K I are nearly flat (766 nm: 25, 694 nm: 20, 404 nm: 18, 580 nm: 17), so the model "
          "learned K as \u201cseveral comparably strong lines\u201d. In K-rich pellets (K<sub>2</sub>O \u2265 3 wt %) the 766/770 nm resonance pair is 50\u2013160 times stronger than the 694/691 nm "
          "lines and about 240\u2013320 times stronger than the 580 nm line, and the pair is itself broadened (FWHM \u2248 1.2 nm at a channel step of 0.03\u20130.05 nm). This is the "
          "consequence of Eq. 1: it extrapolates a single, conventional relative-intensity table to other temperatures, while a real plasma at a given temperature and "
          "electron density has line ratios determined by <i>g</i><sub>k</sub><i>A</i><sub>ki</sub> and the level populations.{c:aragon,tognoni} The effect of the plasma temperature on the prediction accuracy of LIBS "
          "regression models has been reported for data of this family.{c:lepore_grl} For Ti, six of the ten strongest Ti I lines (498\u2013507 nm) fall into the "
          "spectrometer gap, the strongest line at 521.04 nm is weak in the real spectra, and Ti II lines, which dominate in real plasmas, are not in the model at all. The "
          "failure for Al is probably caused by blending with the broad Ca II lines at 393 and 397 nm, but we did not test this. Ar I, C I, Li I and O I were also reported in "
          "27 %, 40 %, 42 % and 45 % of the spectra; Ar, C and O are plausible from air and moisture, but no ground truth exists for any of them."),
    ("p", "These results must be read narrowly: one instrument, one atmosphere, one pulse energy and eight rock-forming elements. They show that a model that is almost perfect on its own "
          "generator can lose a third of the elements in real spectra, and that the missing piece is physics in the intensity model, not model capacity. We did not compare with a "
          "conventional baseline such as peak-picking with a NIST lookup or non-negative least-squares fitting of line templates; without one, the numbers here cannot be "
          "used to claim an advantage over existing identification procedures."),
    ("rp", "Camera model.", "On 3000 synthetic camera spectra the camera model reached F1 = 0.76 (95 % CI 0.750\u20130.773; precision 0.84, recall 0.70) with 57.6 % of "
           "spectra fully correct (Table 5, Fig. 6). The laboratory model applied to the same spectra gave F1 = 0.14, which is the reason a separate camera model is needed. "
           "F1 decreases smoothly with line width (0.80 for 1.5\u20133 nm to 0.62 for 12\u201330 nm), with calibration error (0.79 for < 2 nm to 0.63 for > 5 nm) and with the number of species "
           "(0.83, 0.79, 0.62 for one, two, three). The CFL source class was recognised with a recall of 0.92 and a false-positive rate of 0.4 %. Single-line species were recognised worst "
           "(Na I recall 0.34, O I 0.44, Ar I 0.52, H I 0.56). Visibility does not explain this: only 5.5 % of the positive labels have their own peak below 10 % of full scale, and "
           "Na I has a median own peak of 60 %. Recall does rise with visibility (0.35, 0.47, 0.58 and 0.83 for peaks < 10 %, 10\u201320 %, 20\u201350 % and \u2265 50 %), but is 0.83 at best. "
           "A single line in a source with foreign lines and a calibration error of \u00b15 nm cannot be told from an interferer: Na D at 589 nm lies next to Eu<sup>3+</sup> at 593 nm and "
           "Hg at 577/579 nm. Training for 24 more epochs raised the synthetic F1 from 0.761 to 0.779 (paired \u0394F1 = +0.018, 95 % CI 0.013\u20130.025), but gave no change in the "
           "full pipeline on 1500 virtual photographs (F1 0.835 versus 0.834), so the original checkpoint was kept, and the limit is set by the information content of a calibrated, "
           "low-resolution profile, not by training length."),
    ("p", "The complete pipeline on 400 virtual photographs found the band in all cases and calibrated against the CFL in all cases (RMS 0.28 nm). With the continuum gate the "
          "overall F1 was 0.83 (0.88, 0.85 and 0.71 for one, two and three species). Restricting the output to species confirmed by the line-match step gave a precision of 0.95 and a recall of 0.66 "
          "(F1 = 0.78), against F1 = 0.83 for the unconfirmed output. Raw network output declares at least one species in 11\u201313 % of the source-free synthetic spectra, which the gate "
          "removes for continuous spectra. Each of these values refers to simulated photographs that share assumptions with the generator."),
    ("rp", "Real photographs.", "The two photographs (Table 6) are a diagnostic, not a statistic. For the spiral CFL, the earlier version of the model returned nothing above 50 %. The "
           "current model returned Hg I at 52 %, correct and confirmed by the line match, together with Ba I at 76 %, which was not confirmed and is flagged as such in the interface. "
           "The dedicated CFL class was not among the top five. For the CD rainbow, automatic band finding selected the wrong region and the result (Li I, not confirmed) was meaningless. "
           "With a manual ROI across the rainbow, the model gave Hg I at 84 % (confirmed) and CFL at 43 %, consistent with a fluorescent tube; calibration used only three lines, "
           "and the rainbow is unresolved (lines about 30\u201340 nm wide), so confidence is low. With a correct ROI, Hg I was found and confirmed in both photographs, "
           "while a false positive remained and was caught only by the confirmation step. Evaluating the accuracy of this pipeline needs at least 30\u201350 labelled photographs with known sources, "
           "different cameras and gratings; we do not have them."),
    ("rp", "Limitations and outlook.", "The principal limitations are (i) the intensity model (NIST Rel with a Boltzmann factor) instead of line strengths from <i>g</i><sub>k</sub><i>A</i><sub>ki</sub> "
           "with Saha ionisation; (ii) 27 neutral species and only two ions, so that, for instance, Ti II and Fe II are absent; (iii) no molecular bands (OH, N<sub>2</sub>, CN); "
           "(iv) no calibrated probabilities on real data, which would need an ensemble or temperature scaling on a labelled real set; (v) no domain adaptation, since fine-tuning on "
           "SuperLIBS would invalidate it as a test unless samples are split by pellet; and (vi) the missing conventional baseline. The agreement of the synthetic mixture stress "
           "test with the direction of the real-data change (v2 to v3) suggests that training on a realistic number of species is a necessary step, while the K and Ti results show it is not sufficient."),
    ("h", "CONCLUSIONS"),
    ("p", "A compact CNN\u2013Transformer trained only on synthetic spectra built from NIST lines identifies atomic species in synthetic mixtures with F1 = 0.988, and widening the "
          "training mixtures to eight species keeps F1 at 0.95 for eight species. On 2503 real LIBS spectra of rock pellets the same model detects five of eight major elements in "
          "87\u2013100 % of the cases where they exceed 1 wt %, does not detect K, Ti (\u2264 2 %) and mostly Al (23 %), and falsely reports Hg I in 28.6 % of the spectra. The synthetic score does "
          "not carry over to real data, and its calibration (ECE 0.004) does not either. A measured cause for K is the use of NIST relative intensities; computing line strengths from "
          "level data, including ionic lines, and calibrating probabilities on labelled real spectra are the next steps. A separate model and a colour-checked calibration pipeline "
          "bring the approach to a grating and a camera (F1 = 0.76 on synthetic camera spectra), but evidence on real photographs is limited to two images and should not be read as accuracy."),
    ("h", "ASSOCIATED CONTENT"),
    ("p9", "Code, trained weights (laboratory model v3 and camera model), the NIST line table (data/nist_lines.csv), evaluation scripts, the JavaScript browser application and the "
           "scripts that regenerate every figure of this paper are available at https://github.com/bibaermek-stack/raspadatom. SuperLIBS spectra are available from Zenodo "
           "(DOI 10.5281/zenodo.10287455); the two photographs are not redistributed."),
]

TABLE_CAPTIONS = [
    "Table 1. Parameters of the Synthetic Spectrum Generators",
    "Table 2. Performance of Laboratory Model Versions on 4000 New Synthetic Spectra (1\u20133 Species)",
    "Table 3. Stress Test with 1\u20138 Species per Spectrum (2400 Synthetic Spectra): F1 / Recall / Exact Match",
    "Table 4. Detection Frequency on 2503 Real LIBS Spectra (SuperLIBS, Earth Atmosphere, 2.4 mJ)",
    "Table 5. Camera Model on 3000 Synthetic Camera Spectra, Split by Condition",
    "Table 6. Diagnostic Run on Two Real Photographs (n = 2; Not a Statistic)",
]

TABLES = [
    # Table 1
    dict(header=["Parameter", "Laboratory generator", "Camera generator"], widths=[1.6, 2.6, 2.6], rows=[
        ["Wavelength grid", "200\u2013900 nm, 2048 points", "380\u2013780 nm, 1024 points"],
        ["Classes", "29 atomic species (27 neutral + Mg II, Ca II)", "28 atomic species + CFL source class"],
        ["Species per spectrum", "1\u20133 (v1, v2), 1\u20138 (v3), uniform", "1\u20133 (50/30/20 %); 10 % CFL, 10 % no atomic species"],
        ["Temperature T", "4000\u201315\u2009000 K, uniform", "4000\u201315\u2009000 K, uniform"],
        ["Line width (FWHM)", "0.6\u20133 nm", "1.5\u201310 nm (80 %), 8\u201328 nm (20 %)"],
        ["Profile", "Pseudo-Voigt, \u03b7 \u2208 [0, 1]", "Pseudo-Voigt, \u03b7 \u2208 [0, 0.7]"],
        ["Calibration error", "Offset, SD 0.3 nm", "Offset, scale and quadratic term; 25 % coarse (SD 5 nm, 1.5 %)"],
        ["Intensity model", "NIST Rel \u00d7 Boltzmann factor", "NIST Rel \u00d7 Boltzmann factor \u00d7 log-normal per-line deviation"],
        ["Distortions", "Baseline, shot and read noise", "Sensitivity curve, saturation, blooming, continuum, foreign lines"],
        ["Label rule", "All species used in the mixture", "Only species with own peak \u2265 5 % of full scale and \u2265 3 \u03c3"],
    ]),
    # Table 2
    dict(header=["Metric", "v1", "v2", "v3 (final)"], widths=[2.6, 1.4, 1.4, 1.5], rows=[
        ["F1 [95 % CI]", "0.9747 [0.9721\u20130.9772]", "0.9759 [0.9735\u20130.9783]", "0.9879 [0.9861\u20130.9895]"],
        ["Exact match", "90.9 %", "91.1 %", "95.3 % [94.6\u201395.9]"],
        ["Temperature MAE (mean predictor: 2706 K)", "585 K", "581 K", "585 K [566\u2013603]"],
        ["F1, JavaScript port, 400 spectra", "0.9760", "0.9772", "0.9864"],
        ["Temperature MAE, JavaScript port", "599 K", "605 K", "593 K"],
        ["F1 for 1 / 2 / 3 species", "\u2013", "\u2013", "0.995 / 0.992 / 0.983"],
        ["ECE (15 bins) / Brier score", "\u2013", "\u2013", "0.004 / 0.0015"],
    ]),
    # Table 3
    dict(header=["Species in mixture", "v2 (trained on 1\u20133)", "v3 (trained on 1\u20138)"], widths=[1.8, 2.5, 2.5], rows=[
        ["1", "0.998 / 1.000 / 99.6 %", "0.991 / 1.000 / 98.1 %"],
        ["2", "0.983 / 0.971 / 93.2 %", "0.989 / 0.989 / 95.8 %"],
        ["3", "0.963 / 0.940 / 79.1 %", "0.981 / 0.979 / 88.7 %"],
        ["4", "0.925 / 0.875 / 53.7 %", "0.977 / 0.971 / 83.6 %"],
        ["5", "0.893 / 0.814 / 30.9 %", "0.975 / 0.964 / 79.9 %"],
        ["6", "0.836 / 0.725 / 12.4 %", "0.957 / 0.934 / 63.5 %"],
        ["7", "0.802 / 0.679 / 4.1 %", "0.955 / 0.925 / 59.3 %"],
        ["8", "0.758 / 0.618 / 0.3 %", "0.950 / 0.917 / 48.2 %"],
    ]),
    # Table 4
    dict(header=["Element (oxide \u2265 1 wt %)", "Spectra", "v2 (1\u20133 species)", "v3 (1\u20138 species)"], widths=[2.3, 1.1, 1.7, 1.7], rows=[
        ["Si", "2501", "0.978", "1.000"], ["Ti", "1335", "0.000", "0.000"], ["Al", "2454", "0.000", "0.232"],
        ["Fe", "2347", "0.001", "0.869"], ["Mg", "1842", "0.876", "0.999"], ["Ca", "1938", "0.935", "0.997"],
        ["Na", "2192", "1.000", "1.000"], ["K", "1434", "0.000", "0.015"],
        ["Micro-averaged recall (\u2265 1 wt %)", "", "0.503", "0.692"],
        ["Hg I false alarm (absent from pellets)", "2503", "48.3 %", "28.6 %"],
        ["He, Ne, Kr, Xe, Cd false alarm", "2503", "0 %", "\u2264 0.04 %"],
    ]),
    # Table 5
    dict(header=["Condition", "Precision", "Recall", "F1"], widths=[2.8, 1.3, 1.3, 1.3], rows=[
        ["All spectra (F1 95 % CI 0.750\u20130.773)", "0.839", "0.696", "0.761"],
        ["FWHM 1.5\u20133 nm", "0.866", "0.744", "0.800"],
        ["FWHM 3\u20136 nm", "0.860", "0.743", "0.798"],
        ["FWHM 6\u201312 nm", "0.840", "0.681", "0.752"],
        ["FWHM 12\u201330 nm", "0.779", "0.516", "0.621"],
        ["Calibration error < 2 nm", "0.868", "0.729", "0.792"],
        ["Calibration error 2\u20135 nm", "0.856", "0.704", "0.773"],
        ["Calibration error > 5 nm", "0.743", "0.549", "0.631"],
        ["1 species", "0.819", "0.846", "0.833"],
        ["2 species", "0.884", "0.718", "0.793"],
        ["3 species", "0.816", "0.501", "0.621"],
        ["Laboratory model on the same spectra", "0.115", "0.194", "0.144"],
    ]),
    # Table 6
    dict(header=["Photograph, ROI", "Calibration", "v2 answer", "v3 top 3", "v3 proposal \u2192 confirmed"], widths=[1.35, 1.35, 1.2, 1.4, 1.5], rows=[
        ["Spiral CFL, manual", "CFL, 5 lines, RMS 1.12 nm, quadratic", "H I 43 %, Ni I 18 %, Na I 16 %; no proposal", "Ba I 76 %, Hg I 52 %, H I 23 %", "Ba I, Hg I \u2192 Hg I"],
        ["CD rainbow, automatic", "CFL, 3 lines, RMS 0.79 nm, unreliable", "O I 48 %, Li I 28 %; no proposal", "Li I 56 %, O I 34 %, Na I 11 %", "Li I \u2192 none"],
        ["CD rainbow, manual", "CFL, 3 lines, RMS 0.19 nm, unreliable", "Hg I 27 %, H I 10 %; no proposal", "Hg I 84 %, CFL 43 %, O I 9 %", "Hg I \u2192 Hg I"],
    ]),
]

FIG_CAPTIONS = [
    ("Fig. 1", "Spectra and generator. (a) NIST line positions and relative intensities (log scale) of four of the 29 species. (b) Synthetic spectra of one fixed Na I + Hg I + Ca I "
               "mixture at three temperatures and instrumental widths. (c) A random training example with three species, noise and baseline."),
    ("Fig. 2", "Architecture of the CNN\u2013Transformer. The spectrum and its square root enter two convolution blocks, 128 tokens pass through two Transformer encoder layers, and "
               "two linear heads give species probabilities and the normalised temperature."),
    ("Fig. 3", "Laboratory model on synthetic data. (a) F1 and exact-match rate versus the number of species in the mixture, v2 (trained on 1\u20133 species, values from the run log) and v3 "
               "(trained on 1\u20138; recomputed on 2400 spectra); the shaded region is outside the v2 training range. (b) F1 per species (4000 spectra, v3; the vertical axis starts at 0.90). "
               "(c) Reliability diagram of the v3 probabilities; bins with 30 or fewer predictions are omitted."),
    ("Fig. 4", "Grating-camera pipeline. (a) Processing steps from image to species. (b) A synthetic camera spectrum of a two-species source with the model's top three outputs. "
               "(c) A synthetic CFL source with the model's output. Panels (b) and (c) are generator outputs, not photographs."),
    ("Fig. 5", "Laboratory model on real LIBS spectra (SuperLIBS, 2503 spectra, not used for training). (a) Detection frequency of each major element in spectra whose oxide content "
               "is at least 1 wt %. (b) Frequency of reporting Hg I, which is absent from the pellets. Values are from the project's run log; the dataset could not be re-downloaded."),
    ("Fig. 6", "Camera model on 3000 synthetic camera spectra: precision, recall and F1 as a function of (a) line width, (b) calibration error and (c) the number of species in the source."),
]

AUTHOR_BIO = [
    "Beibarys Yermekuly, Khoja Akhmet Yassawi University, Turkistan, Kazakhstan. <hl>[Degree / position.]</hl> "
    "Research interests: atomic emission spectroscopy, machine learning for spectral analysis, low-cost camera spectrometers.",
    "Almagul Ualikhan, Khoja Akhmet Yassawi University, Turkistan, Kazakhstan. <hl>[Degree / position.]</hl> "
    "Research interests: atomic emission spectroscopy, machine learning for spectral analysis, low-cost camera spectrometers.",
]
ACK = "This research received no external funding. The authors thank the SuperLIBS team at Mount Holyoke College for releasing their spectra and the maintainers of the NIST Atomic Spectra Database."


# ------------------------------------------------------------------ OMML
MNS = 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def mr(t, plain=False):
    t = t.replace("&", "&amp;").replace("<", "&lt;")
    sty = '<m:rPr><m:sty m:val="p"/></m:rPr>' if plain else ""
    font = '<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr>'
    return f'<m:r>{sty}{font}<m:t xml:space="preserve">{t}</m:t></m:r>'


def msub(b, s): return f"<m:sSub><m:e>{b}</m:e><m:sub>{s}</m:sub></m:sSub>"
def msup(b, s): return f"<m:sSup><m:e>{b}</m:e><m:sup>{s}</m:sup></m:sSup>"
def mfrac(n, d): return f"<m:f><m:num>{n}</m:num><m:den>{d}</m:den></m:f>"
def mdel(x, b="(", e=")"): return f'<m:d><m:dPr><m:begChr m:val="{b}"/><m:endChr m:val="{e}"/></m:dPr><m:e>{x}</m:e></m:d>'
def mhat(x): return f'<m:acc><m:accPr><m:chr m:val="\u0302"/></m:accPr><m:e>{x}</m:e></m:acc>'
def mbar(x): return f'<m:bar><m:barPr><m:pos m:val="top"/></m:barPr><m:e>{x}</m:e></m:bar>'
def mrad(x): return f'<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>{x}</m:e></m:rad>'
def mnary(ch, lo, hi, body): return f'<m:nary><m:naryPr><m:chr m:val="{ch}"/><m:limLoc m:val="undOvr"/></m:naryPr><m:sub>{lo}</m:sub><m:sup>{hi}</m:sup><m:e>{body}</m:e></m:nary>'


def eq_xml(name: str) -> str:
    kT = lambda sub=None: mr("k") if False else (msub(mr("k"), mr("B")) + (mr("T") if sub is None else msub(mr("T"), mr(sub, True))))  # noqa: E731
    if name == "eq1":
        return (msub(mr("S"), mr("ki")) + mr("=") + msub(mr("Rel"), mr("ki")) + mr("exp", True)
                + mdel(mr("\u2212") + msub(mr("E"), mr("k")) + mdel(mfrac(mr("1"), kT()) + mr("\u2212") + mfrac(mr("1"), kT("ref"))), "[", "]"[0:1]))
    if name == "eq2":
        g = mr("exp", True) + mdel(mr("\u2212") + mfrac(msup(mr("x"), mr("2", True)), mr("2") + msup(mr("\u03c3"), mr("2", True))))
        l = mfrac(mr("1", True), mr("1", True) + mr("+") + msup(mdel(mfrac(mr("x"), mr("\u03b3"))), mr("2", True)))
        return mr("P") + mdel(mr("x")) + mr("=") + mdel(mr("1") + mr("\u2212") + mr("\u03b7")) + g + mr("+") + mr("\u03b7") + l
    if name == "eq3":
        return (mr("L") + mr("=") + mr("\u2212") + mfrac(mr("1"), mr("C")) + mnary("\u2211", mr("c") + mr("=") + mr("1", True), mr("C"),
                mdel(msub(mr("y"), mr("c")) + mr("ln", True) + msub(mr("p"), mr("c")) + mr("+") + mdel(mr("1") + mr("\u2212") + msub(mr("y"), mr("c"))) + mr("ln", True)
                     + mdel(mr("1") + mr("\u2212") + msub(mr("p"), mr("c"))), "[", "]"))
                + mr("+") + msub(mr("w"), mr("T")) + msup(mdel(mhat(mr("T")) + mr("\u2212") + mr("T")), mr("2", True)))
    if name == "eq4":
        return (mr("ECE") + mr("=") + mnary("\u2211", mr("m") + mr("=") + mr("1", True), mr("M"),
                mfrac(mr("|") + msub(mr("B"), mr("m")) + mr("|"), mr("N")) + mr("|") + msub(mr("a"), mr("m")) + mr("\u2212") + msub(mbar(mr("p")), mr("m")) + mr("|")))
    raise KeyError(name)


# ------------------------------------------------------------------ DOCX көмекшілері
TOKEN = re.compile(r"(<hl>|</hl>|<i>|</i>|<b>|</b>|<sub>|</sub>|<sup>|</sup>|\{c:[^}]*\})")


def add_runs(par, markup: str, size=None, bold=False, base_italic=False):
    st = {"i": base_italic, "b": bold, "sub": False, "sup": False, "hl": False}
    for tok in TOKEN.split(markup):
        if not tok:
            continue
        if tok.startswith("{c:"):
            run = par.add_run(cite_numbers(tok[3:-1].split(",")))
            run.font.superscript = True
            if size: run.font.size = Pt(size)
            continue
        m = re.fullmatch(r"<(/?)(hl|i|b|sub|sup)>", tok)
        if m:
            st[m.group(2)] = not m.group(1)
            continue
        run = par.add_run(tok)
        run.font.italic = st["i"] or None
        run.font.bold = st["b"] or None
        if st["sub"]:
            run.font.subscript = True
        if st["sup"]:
            run.font.superscript = True
        if st["hl"]:
            run.font.highlight_color = WD_COLOR_INDEX.YELLOW
        if size:
            run.font.size = Pt(size)


def spacing(par, line=2.0, after=0, before=0):
    pf = par.paragraph_format
    pf.line_spacing = line
    pf.space_after = Pt(after)
    pf.space_before = Pt(before)


def set_cell_border(cell, **kw):
    tcPr = cell._tc.get_or_add_tcPr()
    b = tcPr.find(qn("w:tcBorders"))
    if b is None:
        b = OxmlElement("w:tcBorders"); tcPr.append(b)
    for edge, sz in kw.items():
        e = OxmlElement(f"w:{edge}")
        e.set(qn("w:val"), "single"); e.set(qn("w:sz"), str(sz)); e.set(qn("w:space"), "0"); e.set(qn("w:color"), "000000")
        b.append(e)


def add_table(doc, spec):
    rows, hdr, widths = spec["rows"], spec["header"], spec["widths"]
    t = doc.add_table(rows=1 + len(rows), cols=len(hdr))
    t.alignment = 1
    t.autofit = False
    for ri, row in enumerate([hdr] + rows):
        for ci, val in enumerate(row):
            c = t.cell(ri, ci)
            c.width = Inches(widths[ci])
            p = c.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT if ci == 0 else WD_ALIGN_PARAGRAPH.CENTER
            spacing(p, 1.0, 1, 1)
            if ri < len(rows):
                p.paragraph_format.keep_with_next = True  # кестені бір бетте ұстау
            add_runs(p, val, size=8, bold=(ri == 0))
            if ri == 0:
                set_cell_border(c, top=8, bottom=4)
            if ri == len(rows):
                set_cell_border(c, bottom=8)
    return t


def make_equation(doc, name, num):
    p = doc.add_paragraph()
    spacing(p, 2.0)
    ppr = p._p.get_or_add_pPr()
    tabs = parse_xml(f'<w:tabs {MNS}><w:tab w:val="center" w:pos="4860"/><w:tab w:val="right" w:pos="9720"/></w:tabs>')
    ppr.insert(0, tabs)  # w:tabs must precede w:spacing in CT_PPr
    p.add_run("\t")
    p._p.append(parse_xml(f"<m:oMath {MNS}>{eq_xml(name)}</m:oMath>"))
    p.add_run(f"\t({num})")
    return p


def add_page_number_footer(section):
    f = section.footer
    f.is_linked_to_previous = False
    p = f.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for typ, txt in (("begin", None), (None, " PAGE "), ("end", None)):
        r = p.add_run()
        if typ:
            fc = OxmlElement("w:fldChar"); fc.set(qn("w:fldCharType"), typ); r._r.append(fc)
        else:
            it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = txt; r._r.append(it)
        r.font.size = Pt(9)


def build(with_figures: bool, out: Path):
    ORDER.clear()
    doc = docx.Document(str(TEMPLATE))
    body = doc.element.body
    final_sect = body.find(qn("w:sectPr"))
    for ch in list(body):
        if ch is not final_sect:
            body.remove(ch)
    # бір бөлім: шаблонның бет өлшемі мен жол нөмірлеуі сақталады; басқа бастапқы бет нөмірі алынады
    for tag in ("w:pgNumType", "w:type", "w:footerReference", "w:headerReference"):
        for e in final_sect.findall(qn(tag)):
            final_sect.remove(e)
    add_page_number_footer(doc.sections[0])

    def par(style="Normal", align=None, line=2.0):
        p = doc.add_paragraph(style=style)
        spacing(p, line)
        if align is not None:
            p.alignment = align
        return p

    # --- тақырып блогы (шаблонның BB_Author_Name, Normal, FA_Author_Info_Subtitle стильдері)
    p = par("BB_Author_Name", WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, TITLE, size=16, bold=True)
    p = par("BB_Author_Name", WD_ALIGN_PARAGRAPH.JUSTIFY); add_runs(p, AUTHORS, size=10.5)
    p = par("Normal", WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, AFFIL)
    par()
    p = par(); add_runs(p, EMAIL)
    par()
    p = par(); add_runs(p, "ABSTRACT", size=14, bold=True)
    p = par(); add_runs(p, ABSTRACT)
    par()

    for item in BODY:
        kind = item[0]
        if kind == "h":
            p = par(align=WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, item[1], size=14, bold=True)
        elif kind == "p":
            p = par(); add_runs(p, item[1])
        elif kind == "p9":
            p = par(); add_runs(p, item[1])
        elif kind == "rp":
            p = par(); add_runs(p, item[1] + " ", bold=True); add_runs(p, item[2])
        elif kind == "eq":
            make_equation(doc, item[1], item[2])
    par()

    # --- AUTHOR INFORMATION
    p = par(align=WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, "AUTHOR INFORMATION", size=14, bold=True)
    for bio in AUTHOR_BIO:
        p = par(); add_runs(p, bio)
    p = par(); add_runs(p, "Notes", bold=True)
    p = par(); add_runs(p, "The authors declare no competing financial interest. <hl>[Confirm before submission.]</hl>")
    par()
    p = par(align=WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, "ACKNOWLEDGMENT", size=14, bold=True)
    p = par(); add_runs(p, ACK)
    par()

    # --- REFERENCES
    p = par(align=WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, "REFERENCES", size=14, bold=True)
    for i, k in enumerate(ORDER, 1):
        p = par("EndNote Bibliography", WD_ALIGN_PARAGRAPH.LEFT)
        p.paragraph_format.left_indent = Pt(14.2); p.paragraph_format.first_line_indent = Pt(-14.2)
        add_runs(p, f"{i}.\t" + REFS[k], size=10.5)
    # --- Tables
    doc.add_page_break()
    p = par("EndNote Bibliography", WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, "Tables", size=14, bold=True)
    for cap, spec in zip(TABLE_CAPTIONS, TABLES):
        p = par(line=1.0); p.paragraph_format.space_after = Pt(3); p.paragraph_format.keep_with_next = True
        add_runs(p, cap, size=8, bold=True)
        add_table(doc, spec)
        par(line=1.0)
    # --- Figure captions
    p = par("EndNote Bibliography", WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, "Figure Captions", size=14, bold=True)
    for i, (lab, txt) in enumerate(FIG_CAPTIONS, 1):
        p = par("EndNote Bibliography", WD_ALIGN_PARAGRAPH.LEFT)
        add_runs(p, lab + " ", size=10.5, bold=True); add_runs(p, txt, size=10.5)
        if with_figures:
            q = doc.add_paragraph(); q.alignment = WD_ALIGN_PARAGRAPH.CENTER
            q.add_run().add_picture(str(PAPER / "figures" / f"Fig{i}.jpg"), width=Inches(6.4))
    p = par("EndNote Bibliography", WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, "Graphic Abstract", size=14, bold=True)
    if with_figures:
        q = doc.add_paragraph(); q.alignment = WD_ALIGN_PARAGRAPH.CENTER
        q.add_run().add_picture(str(PAPER / "figures" / "GraphicalAbstract.jpg"), width=Inches(6.4))
    else:
        p = par("EndNote Bibliography", WD_ALIGN_PARAGRAPH.LEFT); add_runs(p, "Submitted as a separate JPEG file (GraphicalAbstract.jpg); figures Fig1\u2013Fig6 are also separate JPEG files.", size=10.5)

    # басқа бөлімдердің қалдықтарын алып тастау: sectPr соңында болуы керек
    body.remove(final_sect); body.append(final_sect)
    doc.core_properties.title = TITLE
    doc.core_properties.author = ""
    doc.core_properties.last_modified_by = ""
    doc.core_properties.comments = ""
    doc.save(str(out))
    return len(ORDER)


if __name__ == "__main__":
    n = build(False, PAPER / "Manuscript_AtSpectrosc.docx")
    build(True, PAPER / "Manuscript_AtSpectrosc_with_figures.docx")
    print("references:", n)
