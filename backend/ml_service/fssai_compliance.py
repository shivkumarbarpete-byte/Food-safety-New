"""
fssai_compliance.py
-------------------
FSSAI (Food Safety and Standards Authority of India) Compliance & Standards Engine.
Validates ingredients, food additive concentration limits (ppm), pesticide residue MRLs,
banned adulterants, and 14-digit FSSAI food business operator (FBO) license numbers
according to the Food Safety and Standards (Food Products Standards and Food Additives)
Regulations, 2011 & Gazette Amendments.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("FSSAICompliance")
logger.setLevel(logging.INFO)

# Indian State / UT codes for 14-digit FSSAI License validation (digits 2 & 3)
INDIAN_STATE_CODES = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
    "24": "Gujarat", "25": "Daman & Diu", "26": "Dadra & Nagar Haveli", "27": "Maharashtra",
    "28": "Andhra Pradesh", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala",
    "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman & Nicobar", "36": "Telangana",
    "37": "Ladakh", "99": "Headquarters / Central Authority"
}

# --- Banned / Prohibited Substances under FSS Act (Section 26 / Regulations) ---
FSSAI_BANNED_SUBSTANCES: Dict[str, Dict[str, str]] = {
    "potassium bromate": {
        "hazard": "Carcinogenic oxidizing agent",
        "regulation": "FSSAI Notification F.No. P.15025/264/13-PA/FSSAI (Banned in bakery products since 2016)",
        "severity": "CRITICAL_BANNED"
    },
    "potassium iodate": {
        "hazard": "Thyroid disruption risk in flour processing",
        "regulation": "FSSAI Food Additives Regulation (Prohibited in bread/bakery flour)",
        "severity": "CRITICAL_BANNED"
    },
    "brominated vegetable oil": {
        "hazard": "Organ toxicity and bromine accumulation",
        "regulation": "FSSAI Prohibition and Restriction on Sales Regulation 2.3.14 (Prohibited in all beverages)",
        "severity": "CRITICAL_BANNED"
    },
    "bvo": {
        "hazard": "Bromine toxicity",
        "regulation": "FSSAI Prohibition on Sales Regulation 2.3.14",
        "severity": "CRITICAL_BANNED"
    },
    "rhodamine b": {
        "hazard": "Industrial textile dye, neurotoxic and carcinogenic",
        "regulation": "FSSAI Section 26 & Food Safety Order (Strict ban in cotton candy, sauces, chili powders)",
        "severity": "CRITICAL_BANNED"
    },
    "metanil yellow": {
        "hazard": "Industrial dye causing testicular and kidney damage",
        "regulation": "FSSAI Section 26 (Banned synthetic color in turmeric, pulses, biryani spices)",
        "severity": "CRITICAL_BANNED"
    },
    "auramine": {
        "hazard": "Carcinogenic dye",
        "regulation": "FSSAI Food Additives Prohibition clause",
        "severity": "CRITICAL_BANNED"
    },
    "sudan dye": {
        "hazard": "Genotoxic carcinogen (Sudan I to IV)",
        "regulation": "FSSAI Alert for Export/Domestic Spices (Strict zero tolerance)",
        "severity": "CRITICAL_BANNED"
    },
    "sudan i": {"hazard": "Genotoxic carcinogen", "regulation": "FSSAI Zero Tolerance Rule", "severity": "CRITICAL_BANNED"},
    "sudan iv": {"hazard": "Genotoxic carcinogen", "regulation": "FSSAI Zero Tolerance Rule", "severity": "CRITICAL_BANNED"},
    "lead chromate": {
        "hazard": "Neurotoxic heavy metal compound",
        "regulation": "FSSAI Food Adulteration Prohibition (Illegal in turmeric/chili powders)",
        "severity": "CRITICAL_BANNED"
    },
    "khesari dal": {
        "hazard": "Contains BOAA causing permanent neurolathyrism / lower-limb paralysis",
        "regulation": "FSSAI Prohibition on Sale Regulation 2.3.15 (Lathyrus sativus)",
        "severity": "CRITICAL_BANNED"
    },
    "melamine": {
        "hazard": "Renal failure and urinary bladder stones",
        "regulation": "FSSAI Food Products Standards Regulation (Zero tolerance in milk / infant formula)",
        "severity": "CRITICAL_BANNED"
    },
    "calcium carbide": {
        "hazard": "Arsenic and phosphorus hydride emission in artificial fruit ripening",
        "regulation": "FSSAI Regulation 2.3.5 (Prohibition of artificial ripening by acetylene gas)",
        "severity": "CRITICAL_BANNED"
    }
}

# --- Permissible Additive Upper Limits (in mg/kg or ppm) by Category ---
# Based on FSSAI Food Additives Regulations, Appendix A
FSSAI_ADDITIVE_LIMITS: Dict[str, Dict[str, Any]] = {
    # Preservatives
    "ins 211": {
        "name": "Sodium Benzoate",
        "limits": {"beverages": 120, "sauces": 1000, "fruit_products": 1000, "general": 750},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Additives Schedule II (Class II Preservative)",
        "mandatory_label": "Contains Permitted Class II Preservative (INS 211)"
    },
    "ins 202": {
        "name": "Potassium Sorbate",
        "limits": {"beverages": 300, "dairy": 1000, "bakery": 1000, "general": 1000},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Additives Schedule II",
        "mandatory_label": "Contains Permitted Class II Preservative (INS 202)"
    },
    "ins 220": {
        "name": "Sulphur Dioxide",
        "limits": {"fruit_beverages": 70, "dried_fruits": 2000, "sugar_syrups": 100, "general": 70},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Additives Schedule II (Mandatory Allergen Warning for >10 ppm)",
        "mandatory_label": "Contains Sulphites"
    },
    "ins 250": {
        "name": "Sodium Nitrite",
        "limits": {"cured_meats": 100, "infant_food": 0, "general": 100},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Meat & Poultry Standards (Nitrosamine upper limit control)",
        "mandatory_label": "Contains Permitted Preservative (INS 250)"
    },
    "ins 282": {
        "name": "Calcium Propionate",
        "limits": {"bread": 5000, "bakery": 5000, "general": 3000},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Bakery Products Standard",
        "mandatory_label": "Contains Permitted Bread Improver/Mold Inhibitor"
    },
    # Synthetic Colors (Combined total limit across permitted colors is strictly 100 ppm)
    "ins 102": {
        "name": "Tartrazine",
        "limits": {"beverages": 100, "confectionery": 100, "general": 100},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.11.5 (Max 100 ppm combined synthetic color)",
        "mandatory_label": "CONTAINS PERMITTED SYNTHETIC FOOD COLOR(S)"
    },
    "ins 110": {
        "name": "Sunset Yellow FCF",
        "limits": {"beverages": 100, "confectionery": 100, "general": 100},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.11.5",
        "mandatory_label": "CONTAINS PERMITTED SYNTHETIC FOOD COLOR(S)"
    },
    "ins 122": {
        "name": "Carmoisine",
        "limits": {"confectionery": 100, "general": 100},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.11.5",
        "mandatory_label": "CONTAINS PERMITTED SYNTHETIC FOOD COLOR(S)"
    },
    "ins 124": {
        "name": "Ponceau 4R",
        "limits": {"confectionery": 100, "general": 100},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.11.5",
        "mandatory_label": "CONTAINS PERMITTED SYNTHETIC FOOD COLOR(S)"
    },
    "ins 133": {
        "name": "Brilliant Blue FCF",
        "limits": {"general": 100},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.11.5",
        "mandatory_label": "CONTAINS PERMITTED SYNTHETIC FOOD COLOR(S)"
    },
    # Non-Caloric Artificial Sweeteners
    "ins 951": {
        "name": "Aspartame",
        "limits": {"beverages": 700, "confectionery": 1000, "general": 700},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.4.5 (Artificial Sweetener Regulation)",
        "mandatory_label": "Contains Artificial Sweetener. NOT RECOMMENDED FOR PHENYLKETONURICS."
    },
    "ins 955": {
        "name": "Sucralose",
        "limits": {"beverages": 300, "baked_goods": 750, "general": 400},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.4.5",
        "mandatory_label": "Contains Sucralose"
    },
    "ins 950": {
        "name": "Acesulfame Potassium",
        "limits": {"beverages": 350, "general": 500},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Rule 2.4.5",
        "mandatory_label": "Contains Artificial Sweetener"
    },
    # Antioxidants
    "ins 319": {
        "name": "TBHQ",
        "limits": {"fats_oils": 200, "general": 200},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Table 2 (Antioxidants in Edible Oils)",
        "mandatory_label": "Contains Antioxidant (TBHQ)"
    },
    "ins 320": {
        "name": "BHA",
        "limits": {"fats_oils": 200, "general": 200},
        "unit": "ppm (mg/kg)",
        "regulation": "FSSAI Table 2",
        "mandatory_label": "Contains Antioxidant (BHA)"
    },
    # Flavor Enhancers
    "ins 621": {
        "name": "Monosodium Glutamate (MSG)",
        "limits": {"infant_food": 0, "general": 10000},
        "unit": "Good Manufacturing Practice (GMP)",
        "regulation": "FSSAI Packaging & Labelling Regulation 2.2.2 (Prohibited in foods for infants < 12 months)",
        "mandatory_label": "NOT RECOMMENDED FOR INFANTS BELOW 12 MONTHS"
    }
}

# --- FSSAI Pesticide Residue Maximum Residue Limits (MRL in mg/kg) ---
# FSSAI Contaminants, Toxins and Residues Regulations, 2011 & Gazette Amendments
FSSAI_PESTICIDE_MRL: Dict[str, Dict[str, Any]] = {
    "chlorpyrifos": {
        "mrl_mg_kg": 0.05,
        "regulation": "FSSAI Regulation 2.3.1 (Contaminants, Toxins and Residues)",
        "risk": "Organophosphate neurotoxicant"
    },
    "malathion": {
        "mrl_mg_kg": 0.10,
        "regulation": "FSSAI Regulation 2.3.1",
        "risk": "Organophosphate insecticide"
    },
    "glyphosate": {
        "mrl_mg_kg": 0.05,
        "regulation": "FSSAI Order on Maximum Residue Limit for Glyphosate (Tea/Pulses)",
        "risk": "Broad-spectrum systemic herbicide"
    },
    "ethylene oxide": {
        "mrl_mg_kg": 0.10,
        "regulation": "FSSAI Special Advisory for Spices, Sesame & Agricultural Exports (MRL: 0.10 mg/kg)",
        "risk": "Fumigant carcinogen and mutagen (Strict monitoring by FSSAI/EU)"
    },
    "eto": {
        "mrl_mg_kg": 0.10,
        "regulation": "FSSAI Special Advisory for Spices & Condiments",
        "risk": "Ethylene Oxide carcinogen"
    },
    "dimethoate": {
        "mrl_mg_kg": 0.05,
        "regulation": "FSSAI Regulation 2.3.1",
        "risk": "Organophosphate insecticide"
    },
    "carbendazim": {
        "mrl_mg_kg": 0.50,
        "regulation": "FSSAI Regulation 2.3.1",
        "risk": "Systemic benzimidazole fungicide"
    },
    "endosulfan": {
        "mrl_mg_kg": 0.00,
        "regulation": "Supreme Court of India & FSSAI Nationwide Ban (Zero Tolerance)",
        "risk": "Globally banned hazardous organochlorine"
    },
    "ddt": {
        "mrl_mg_kg": 0.00,
        "regulation": "FSSAI Prohibition on Organochlorine Pesticides (Zero Tolerance)",
        "risk": "Bioaccumulative organochlorine"
    }
}


def validate_fssai_license(license_no: Optional[str]) -> Dict[str, Any]:
    """
    Validates Indian FSSAI 14-digit Food Business Operator license number.
    Format:
      - Length: exactly 14 numeric digits
      - 1st digit: Registration type (1=Central License, 2=State License, etc.)
      - 2nd & 3rd digit: Indian State/UT Code (01-37, 99)
      - 4th & 5th digit: Year of enrollment
    """
    if not license_no:
        return {
            "provided": False,
            "is_valid": False,
            "error": "No FSSAI license number provided."
        }

    clean_lic = re.sub(r"[^0-9]", "", str(license_no))

    if len(clean_lic) != 14:
        return {
            "provided": True,
            "license_number": license_no,
            "is_valid": False,
            "error": f"Invalid FSSAI License length ({len(clean_lic)} digits). Must be strictly 14 numeric digits.",
        }

    reg_type = "Central License (HQ)" if clean_lic[0] == "1" else "State License / Registration"
    state_code = clean_lic[1:3]
    state_name = INDIAN_STATE_CODES.get(state_code, "Unknown / Invalid State Code")
    enrollment_year = f"20{clean_lic[3:5]}"

    is_state_valid = state_code in INDIAN_STATE_CODES

    return {
        "provided": True,
        "license_number": clean_lic,
        "is_valid": is_state_valid,
        "registration_type": reg_type,
        "issuing_state_or_ut": state_name,
        "state_code": state_code,
        "registered_year": enrollment_year,
        "error": None if is_state_valid else f"State code '{state_code}' is not a recognized Indian State/UT jurisdiction."
    }


def normalize_token(text: str) -> str:
    """Cleans and standardizes chemical/ingredient tokens."""
    return re.sub(r"[^a-z0-9]", " ", str(text).lower()).strip()


def check_fssai_compliance(
    product_name: str,
    category: Optional[str] = "general",
    ingredients: Optional[List[str]] = None,
    additives: Optional[List[Dict[str, Any]]] = None,
    pesticide_residues: Optional[List[Dict[str, Any]]] = None,
    fssai_license_number: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Main verification pipeline against FSSAI Regulations.
    Cross-checks ingredients, additives, pesticide residues, and license number.
    """
    ingredients = ingredients or []
    additives = additives or []
    pesticide_residues = pesticide_residues or []
    cat_key = (category or "general").lower().replace(" ", "_")

    violations: List[Dict[str, Any]] = []
    matched_regulations: List[str] = []
    safety_notes: List[str] = []
    mandatory_labels: List[str] = []

    # 1. License Check
    lic_result = validate_fssai_license(fssai_license_number)
    if lic_result["provided"] and not lic_result["is_valid"]:
        violations.append({
            "violation_type": "INVALID_FSSAI_LICENSE",
            "item": fssai_license_number,
            "severity": "HIGH",
            "detail": lic_result["error"],
            "regulation": "Food Safety and Standards (Licensing and Registration of Food Businesses) Regulations, 2011"
        })
    elif lic_result["provided"] and lic_result["is_valid"]:
        matched_regulations.append(
            f"FSSAI Licensing Regulations 2011: Verified valid 14-digit license issued by {lic_result['issuing_state_or_ut']}."
        )

    # 2. Check for Banned Substances in Ingredient List
    banned_found = False
    for ing in ingredients:
        clean_ing = normalize_token(ing)
        for banned_key, banned_meta in FSSAI_BANNED_SUBSTANCES.items():
            if banned_key in clean_ing:
                banned_found = True
                violations.append({
                    "violation_type": "PROHIBITED_SUBSTANCE_DETECTED",
                    "item": ing,
                    "matched_substance": banned_key,
                    "severity": banned_meta["severity"],
                    "hazard": banned_meta["hazard"],
                    "regulation": banned_meta["regulation"],
                    "detail": f"Substance '{ing}' is strictly prohibited under Indian Food Safety Regulations."
                })
                matched_regulations.append(banned_meta["regulation"])

    # 3. Check Additive Threshold Limits (ppm / mg/kg)
    for add in additives:
        raw_name = add.get("name", "")
        code = str(add.get("code", "")).lower().replace("-", " ")
        amount = float(add.get("amount_ppm", add.get("measured_value", 0)))

        # Attempt to map code or name to standard INS key
        resolved_key = None
        for key in FSSAI_ADDITIVE_LIMITS:
            if key in code or key in raw_name.lower():
                resolved_key = key
                break

        if resolved_key:
            spec = FSSAI_ADDITIVE_LIMITS[resolved_key]
            limits_map = spec["limits"]
            allowed_max = limits_map.get(cat_key, limits_map.get("general", 1000))

            if allowed_max > 0 and amount > allowed_max:
                violations.append({
                    "violation_type": "PERMISSIBLE_ADDITIVE_LIMIT_EXCEEDED",
                    "item": f"{spec['name']} ({resolved_key.upper()})",
                    "measured_amount": f"{amount} ppm",
                    "permissible_max_limit": f"{allowed_max} ppm",
                    "severity": "CRITICAL" if amount > (allowed_max * 1.5) else "MODERATE",
                    "regulation": spec["regulation"],
                    "detail": f"Concentration {amount} ppm exceeds maximum FSSAI permissible threshold of {allowed_max} ppm for category '{category}'."
                })
                matched_regulations.append(spec["regulation"])
            else:
                if spec.get("mandatory_label"):
                    mandatory_labels.append(spec["mandatory_label"])

    # 4. Check Pesticide Residues against MRLs (mg/kg)
    for pest in pesticide_residues:
        chem_name = pest.get("chemical", pest.get("name", "")).lower().strip()
        measured_val = float(pest.get("amount_mg_kg", pest.get("measured_value", 0)))

        matched_pest_key = next((k for k in FSSAI_PESTICIDE_MRL if k in chem_name), None)
        if matched_pest_key:
            rule = FSSAI_PESTICIDE_MRL[matched_pest_key]
            mrl_limit = rule["mrl_mg_kg"]

            if mrl_limit == 0.00 and measured_val > 0.00:
                violations.append({
                    "violation_type": "BANNED_PESTICIDE_RESIDUE_DETECTED",
                    "item": chem_name.capitalize(),
                    "measured_residue": f"{measured_val} mg/kg",
                    "permissible_mrl": "0.00 mg/kg (Zero Tolerance)",
                    "severity": "CRITICAL_BANNED",
                    "regulation": rule["regulation"],
                    "detail": f"Pesticide '{chem_name}' is banned across India. Detected {measured_val} mg/kg."
                })
                matched_regulations.append(rule["regulation"])
            elif measured_val > mrl_limit:
                violations.append({
                    "violation_type": "PESTICIDE_MRL_EXCEEDED",
                    "item": chem_name.capitalize(),
                    "measured_residue": f"{measured_val} mg/kg",
                    "permissible_mrl": f"{mrl_limit} mg/kg",
                    "severity": "HIGH",
                    "regulation": rule["regulation"],
                    "detail": f"Residue {measured_val} mg/kg exceeds FSSAI MRL of {mrl_limit} mg/kg ({rule['risk']})."
                })
                matched_regulations.append(rule["regulation"])

    # 5. Determine Overall Compliance Status
    has_critical = any(v.get("severity") in ("CRITICAL", "CRITICAL_BANNED") for v in violations)
    has_high = any(v.get("severity") == "HIGH" for v in violations)

    if has_critical or banned_found:
        compliance_status = "Non-Compliant"
        compliance_badge = "REJECTED - VIOLATES FSSAI STANDARDS"
        badge_color = "#E74C3C"  # Red
        fssai_score = max(10, 100 - (len(violations) * 30))
        safety_notes.append("Product fails mandatory FSSAI safety norms. Sale, import, or distribution is prohibited under Section 26 of FSS Act.")
    elif has_high or len(violations) > 0:
        compliance_status = "Non-Compliant"
        compliance_badge = "NON-COMPLIANT"
        badge_color = "#E67E22"  # Orange
        fssai_score = max(40, 100 - (len(violations) * 20))
        safety_notes.append("Product exceeds regulatory limits or contains invalid statutory markings. Rectification required.")
    else:
        compliance_status = "Compliant"
        compliance_badge = "FSSAI COMPLIANT"
        badge_color = "#2ECC71"  # Green
        fssai_score = 98
        safety_notes.append("All tested ingredients, additives, and pesticide residues adhere strictly to permissible FSSAI standards.")

    if mandatory_labels:
        safety_notes.append(f"Statutory packaging disclosures required: {', '.join(set(mandatory_labels))}")

    return {
        "product_name": product_name,
        "category": category,
        "compliance_status": compliance_status,
        "status_badge": compliance_badge,
        "badge_color": badge_color,
        "fssai_compliance_score": fssai_score,
        "is_banned_substance_detected": banned_found,
        "total_violations": len(violations),
        "violations": violations,
        "matched_regulations": list(set(matched_regulations)),
        "mandatory_labeling_declarations": list(set(mandatory_labels)),
        "license_verification": lic_result,
        "safety_notes": safety_notes,
    }

