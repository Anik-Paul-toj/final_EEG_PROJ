# The ML model, mapped to our synopsis

**Project:** Uncertainty-Aware Fuzzy Deep Learning for Alzheimer's Disease Detection Using EEG Signals (Group A07)

## 1. In short

The system reads a resting EEG (eyes closed, 19 sensors) and says how much it resembles EEG from people with Alzheimer's disease or from healthy people.

The model on the website is a **fuzzy rule model**. On people it had never seen, it was right **88.2%** of the time (Alzheimer's vs healthy, 65 people). Fuzzy logic did **not** make it more accurate than ordinary models. What it added is a set of **readable rules**.

## 2. Data

| Item | Value |
|---|---|
| Source | [OpenNeuro ds004504](https://openneuro.org/datasets/ds004504) ([paper](https://doi.org/10.3390/data8060095)) |
| People | 88: 36 Alzheimer's, 29 healthy, 23 frontotemporal dementia |
| Used for training and testing | 65 (Alzheimer's and healthy only) |
| Recording | 19 sensors (10-20 system), 500 Hz, resting, eyes closed |

## 3. How a recording is processed

1. **Filter** to 0.5–45 Hz and reduce to 250 samples per second.
2. **Repair bad sensors** (at most 3) from their neighbours.
3. **Re-reference** to the average of all sensors.
4. **Remove blinks, muscle and heart activity** (ICA with ICLabel).
5. **Cut into 4-second pieces** that overlap by half. Pieces with very large spikes are dropped.
6. **Measure 1,026 numbers per piece:**
   - 171 for each sensor's rhythms and signal shape (frequency and time features).
   - 855 for **connectivity**: how closely each pair of sensors moves together in 5 rhythm bands.
7. **Score each piece**, then average the pieces to get the person's score.

If fewer than 30 clean pieces remain, no result is given and a new recording is requested.

## 4. The fuzzy model

It is a first-order Takagi-Sugeno fuzzy system.

- The **200 most useful numbers** are selected using training people only.
- **3 rules** decide which pattern a piece matches, using the 8 strongest of those numbers.
- Each rule has its own scoring formula over all 200 numbers.
- The final score is the mix of the rule scores, weighted by how well the piece matches each rule.

The 8 numbers used in the rules turned out to be the **theta/alpha ratio** (slow waves compared with the resting rhythm) at different sensors:

| Rule | IF theta/alpha is | Average score | Meaning |
|---|---|---|---|
| 1 | low | 0.22 | leans healthy |
| 2 | medium | 0.46 | uncertain |
| 3 | high | 0.91 | leans Alzheimer's |

This agrees with the known slowing of brain waves in Alzheimer's disease.

**Limits of the explanation:** connectivity is used inside the scoring formulas, not in the IF part. The scoring formulas do much of the work, so a rule is not the whole reason for a result. The model started from a simple model's weights and was then fine-tuned.

## 5. How it was tested

Every test person was **unseen during training**. All pieces from one person stay on the same side, so the model cannot recognise a person instead of the disease.

### Fuzzy vs non-fuzzy (ablation)

10 groups of unseen people, repeated 3 times, power + connectivity numbers:

| Model | Accuracy | Precision | Sensitivity | Specificity | F1 | AUC | Brier |
|---|---|---|---|---|---|---|---|
| Logistic regression | 88.7% | 90.6% | 88.9% | 88.5% | 89.7% | 0.945 | 0.089 |
| Same network, ordinary gate | 89.2% | 91.5% | 88.9% | 89.7% | 90.1% | 0.948 | 0.089 |
| **Fuzzy (on the website)** | **88.2%** | **91.4%** | **87.0%** | **89.7%** | **89.1%** | **0.946** | **0.093** |

The differences are too small to separate the three. (Brier is the error in the scores; lower is better.)

### Other experiments

| Experiment | Result |
|---|---|
| Deep network, power numbers only: plain vs fuzzy layer | 81.0% vs 81.0%; fuzzy slightly better calibrated (ECE 0.080 vs 0.090), difference not significant |
| Standard models, power numbers, one person left out at a time | Logistic regression 86.2%, linear SVM 86.2%, random forest 83.1% |
| Adding connectivity (settings chosen without the test person) | 86.2% → 90.8% (precision 94.1%, F1 91.4%); accuracy gain not significant (p = 0.375) |
| Fuzzy model with 5 named numbers only | 81.0% |
| Setting aside the 30% least certain people (power-only logistic regression) | 85.6% → 91.3% on the rest |

### Noise test (power numbers only)

| Model | Clean | White noise 5 dB | Muscle noise 5 dB |
|---|---|---|---|
| Logistic regression | 85.6% | 83.6% | 83.1% |
| Plain deep network | 81.0% | 63.6% | 60.0% |
| Fuzzy deep network | 81.0% | 64.6% | 61.5% |

Fuzzy logic did not make the model noticeably more resistant to noise.

## 6. Our synopsis objectives: where we stand

| Synopsis says | Status | Notes |
|---|---|---|
| Fuzzy-enhanced deep learning model | **Partly** | A deep network with a fuzzy layer was built and tested (81.0%). The better model on the website is a fuzzy rule system, which is **not deep**. |
| Temporal and frequency features | Done | Plus connectivity |
| Compare with conventional ML | Done | Logistic regression, SVM, random forest |
| Compare with conventional deep learning (CNN, RNN/LSTM) | **Not done** | Only a plain fully connected network was compared |
| Accuracy, precision, sensitivity, specificity, F1, AUC | Done | See section 5 |
| Uncertainty metrics | Partly | Brier, ECE and referral were measured, not all on the final model |
| Ablation of the fuzzy part | Done | No accuracy gain |
| Interpretability | Done, with limits | Three readable rules |
| Robustness to noise | Partly | Not yet run on the final fuzzy model |
| Dashboard / demo | Done | Written for clinicians |

**The title and objectives say "deep learning".** Agree with our guide how to describe this before writing the report: either present both fuzzy models, or adjust the wording.

## 7. Limitations

- Only 65 people, from one hospital. Not tested on data from anywhere else.
- Cannot detect frontotemporal dementia or other conditions.
- The score is not the chance of having the disease.
- The limits for LOW and REFER (0.35 and 0.65) are placeholders.
- Not clinically validated. It is not a diagnosis.

## 8. Corrections needed in the synopsis

- Name the dataset (ds004504) and the testing method (people unseen).
- The Sreedhar paper reports 97–99% on the same dataset, but its figures are inconsistent and its testing method is unclear. Do not use it as the target.
- Fabietti et al. used signals from electrodes inside mouse brains, not EEG.
- Murugan et al. (DEMNET) used MRI scans, not EEG.
- Check the Sreedhar page range: the paper runs 5559–5568.
- The title has a stray colon after "Alzheimer's Disease".

## 9. Where the code is

| What | Where |
|---|---|
| Training and experiments | Colab notebook `FinalYear.ipynb` (Steps 1–20) |
| Cleaning and features on the PC | `ml_service/pipeline.py` |
| Fuzzy model on the PC | `ml_service/fuzzy.py` |
| Web service | `ml_service/app.py` |
| Website | `dashboard/` |
| Model file (not stored in Git) | `ml_service/model.joblib`, also in the project Drive folder |
