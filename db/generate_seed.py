#!/usr/bin/env python3
"""Generate SQL seed data from NBA_offers.xlsx"""
import pandas as pd
import sys
import math

def esc(val):
    """Escape string for SQL"""
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return "NULL"
    s = str(val).strip()
    if s == '' or s == 'nan':
        return "NULL"
    return "'" + s.replace("'", "''") + "'"

def num(val):
    """Format number for SQL"""
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return "NULL"
    try:
        f = float(val)
        if math.isnan(f):
            return "NULL"
        return str(round(f, 2))
    except:
        return "NULL"

def boolean(val):
    """Format boolean for SQL"""
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return "false"
    try:
        return "true" if float(val) >= 1.0 else "false"
    except:
        return "false"

def main():
    xlsx_path = sys.argv[1] if len(sys.argv) > 1 else 'NBA_offers.xlsx'
    xls = pd.ExcelFile(xlsx_path)
    out = []
    out.append("-- =====================================================")
    out.append("-- AUTO-GENERATED SEED DATA from NBA_offers.xlsx")
    out.append("-- =====================================================\n")

    # --- HARDWARE (service_data) ---
    sd = pd.read_excel(xls, 'service_data')
    out.append("-- HARDWARE (service_data)")
    for _, r in sd.iterrows():
        name = r.get('Оборудование')
        if pd.isna(name) or str(name).strip() == '':
            continue
        out.append(f"""INSERT INTO hardware (name, cost_price, exchange_rate, cost_price_no_vat, price_purchase, price_installment_6m, price_installment_12m, price_installment_24m, price_installment_35m, price_installment_36m, price_installment_37m, price_installment_38m, price_discount_1) VALUES ({esc(name)}, {num(r.get('Себестоимость'))}, {num(r.get('КУРС доллпрп'))}, {num(r.get('Себестоимость new, без НДС'))}, {num(r.get('Продажа с НДС'))}, {num(r.get('Рассрочка 6М с НДС'))}, {num(r.get('Рассрочка 12М с НДС'))}, {num(r.get('Рассрочка 24М с НДС'))}, {num(r.get('Рассрочка 35М с НДС'))}, {num(r.get('Рассрочка 36М с НДС'))}, {num(r.get('Рассрочка 37М с НДС'))}, {num(r.get('Рассрочка 38М с НДС'))}, {num(r.get('Продажа со скидкой 1 с НДС'))});""")
    out.append("")

    # --- OFFERS ---
    of = pd.read_excel(xls, 'offers')
    out.append("-- OFFERS")
    
    # Build ownership type mapping
    ownership_map = {
        'Продажа с НДС': 1,
        'Рассрочка 6М с НДС': 2,
        'Рассрочка 12М с НДС': 3,
        'Рассрочка 24М с НДС': 4,
        'Рассрочка 35М с НДС': 5,
        'Рассрочка 36М с НДС': 6,
        'Рассрочка 37М с НДС': 7,
        'Рассрочка 38М с НДС': 8,
        'Продажа со скидкой 1 с НДС': 9,
    }
    
    product_map = {
        'ROUTER': 1, 'STO_PLUS': 2, 'STO_PLUS_PLUS': 3,
        'STO_PLUS_ROUTER': 4, 'TV_BOX': 5, 'TV_BOX_CIFR_DOPAKET': 6,
    }

    channel_codes = ['phone', 'push', 'mail', 'sms', 'lm', 'okc', 'ltv']
    channel_cols = ['actual_phone', 'actual_push', 'actual_mail', 'actual_sms', 'actual_lm', 'actual_okc', 'actual_ltv']

    for _, r in of.iterrows():
        eid = int(r['economic_id'])
        pid = product_map.get(r.get('PRODUCT'), 'NULL')
        hw_int = esc(r.get('hardware_internet')) if not pd.isna(r.get('hardware_internet')) else None
        hw_int_own = ownership_map.get(str(r.get('hardware_internet_ownership', '')).strip())
        hw_tv = esc(r.get('hardware_tv')) if not pd.isna(r.get('hardware_tv')) else None
        hw_tv_own = ownership_map.get(str(r.get('hardware_tv_ownership', '')).strip())

        # hardware IDs will reference by subquery
        hw_int_ref = f"(SELECT id FROM hardware WHERE name = {hw_int} LIMIT 1)" if hw_int else "NULL"
        hw_tv_ref = f"(SELECT id FROM hardware WHERE name = {esc(r.get('hardware_tv'))} LIMIT 1)" if hw_tv else "NULL"
        hw_int_own_ref = str(hw_int_own) if hw_int_own else "NULL"
        hw_tv_own_ref = str(hw_tv_own) if hw_tv_own else "NULL"

        out.append(f"""INSERT INTO offers (economic_id, product_id, offer_name, economic_offer, hardware_internet_id, hardware_internet_ownership_id, hardware_tv_id, hardware_tv_ownership_id, adv_action, internet_tv_discount_abs, internet_tv_discount_pct, internet_tv_discount_period, hardware_internet_discount_pct, hardware_tv_discount_pct, vas_names, vas_prolongation, vas_discount_per, vas_discount_duration, install_price_int, install_price_tv, segment_name) VALUES ({eid}, {pid}, {esc(r.get('OFFER'))}, {esc(r.get('economic_offer'))}, {hw_int_ref}, {hw_int_own_ref}, {hw_tv_ref}, {hw_tv_own_ref}, {esc(r.get('adv_action'))}, {num(r.get('internet_tv_discount_abs'))}, {num(r.get('internet_tv_discount_pct'))}, {num(r.get('internet_tv_discount_period'))}, {num(r.get('hardware_internet_discount_pct'))}, {num(r.get('hardware_tv_discount_pct'))}, {esc(r.get('vas_names'))}, {esc(r.get('vas_prolongation'))}, {num(r.get('vas_discount_per'))}, {num(r.get('vas_discount_duration'))}, {num(r.get('install_price_int'))}, {num(r.get('install_price_tv'))}, {esc(r.get('segment_name'))});""")

    out.append("")

    # --- OFFER CHANNEL STATUS ---
    out.append("-- OFFER CHANNEL STATUS")
    for idx, (_, r) in enumerate(of.iterrows(), 1):
        for code, col in zip(channel_codes, channel_cols):
            is_act = boolean(r.get(col))
            out.append(f"INSERT INTO offer_channel_status (offer_id, channel_code, is_active) VALUES ({idx}, '{code}', {is_act});")
    out.append("")

    # --- AVP RULES ---
    avp = pd.read_excel(xls, 'avp')
    out.append("-- AVP RULES")
    for _, r in avp.iterrows():
        out.append(f"INSERT INTO avp_rules (field_name, sql_condition, is_actual) VALUES ({esc(r.get('FIELD'))}, {esc(r.get('SQL'))}, {boolean(r.get('IS_ACTUAL'))});")
    out.append("")

    # --- VAS DATA ---
    vd = pd.read_excel(xls, 'vas_data')
    out.append("-- VAS DATA")
    for _, r in vd.iterrows():
        col_name = 'Себестоимость без НДС,\n руб. / мес.'
        cost = num(r.get(col_name))
        out.append(f"INSERT INTO vas_data (vas_type, name, cost_no_vat) VALUES ({esc(r.get('Тип VAS'))}, {esc(r.get('Наименование'))}, {cost});")
    out.append("")

    # --- VAS OFFERS ---
    vo = pd.read_excel(xls, 'vas_offers')
    out.append("-- VAS OFFERS")
    for _, r in vo.iterrows():
        comm_date = "NULL"
        if not pd.isna(r.get('communication_date')):
            try:
                comm_date = f"'{pd.Timestamp(r['communication_date']).strftime('%Y-%m-%d')}'"
            except:
                comm_date = "NULL"
        out.append(f"INSERT INTO vas_offers (vas_id, actual_tmk, actual_online, avp_offer, vas_name, vas_d_services, adv_action, communication_date, ap_with_nds, cost_stand_alone_no_vat, trial_days, communication_plan, revenue_month) VALUES ({int(r['vas_id'])}, {boolean(r.get('actual_tmk'))}, {boolean(r.get('actual_online'))}, {esc(r.get('avp_offer'))}, {esc(r.get('vas_name'))}, {esc(r.get('vas_d_services'))}, {esc(r.get('adv_action'))}, {comm_date}, {num(r.get('ap_with_nds'))}, {num(r.get('cost_stand_alone_without_nds'))}, {num(r.get('trial_days'))}, {esc(r.get('communication_plan'))}, {num(r.get('revenue_month'))});")
    out.append("")

    # --- VAS LIST ---
    vl = pd.read_excel(xls, 'vas_list')
    out.append("-- VAS LIST")
    for _, r in vl.iterrows():
        out.append(f"INSERT INTO vas_list (index_col, vas_name, vas_name_calc, vas_type_name, service_name, price_base_vas, vas_cost_standalone, vas_cost_package) VALUES ({num(r.get('index_col'))}, {esc(r.get('vas_name'))}, {esc(r.get('vas_name_calc'))}, {esc(r.get('vas_type_name'))}, {esc(r.get('service_name'))}, {num(r.get('price_base_vas'))}, {num(r.get('vas_cost_standalone'))}, {num(r.get('vas_cost_package'))});")
    out.append("")

    # --- MULTIOFFERS ---
    mo = pd.read_excel(xls, 'multioffers')
    out.append("-- MULTIOFFERS")
    for _, r in mo.iterrows():
        out.append(f"INSERT INTO multioffers (offer_name, base_econ_id_list, vas_id_list, comments) VALUES ({esc(r.get('offer_name'))}, {esc(r.get('base_econ_id_list'))}, {esc(r.get('vas_id_list'))}, {esc(r.get('comments'))});")
    out.append("")

    # --- OFFER RESTRICTIONS ---
    restr = pd.read_excel(xls, 'Ограничения по офферам')
    out.append("-- OFFER RESTRICTIONS")
    for _, r in restr.iterrows():
        out.append(f"INSERT INTO offer_restrictions (product_name, offer_name, offer_conditions, restrictions, product_offer_key, product_code, offer_code) VALUES ({esc(r.get('Продукт'))}, {esc(r.get('Оффер'))}, {esc(r.get('Условия оффера'))}, {esc(r.get('Ограничения'))}, {esc(r.get('Продукт Оффер'))}, {esc(r.get('PRODUCT'))}, {esc(r.get('OFFER'))});")
    out.append("")

    # --- PRODUCT OFFER ---
    po = pd.read_excel(xls, 'product_offer')
    out.append("-- PRODUCT OFFER")
    for _, r in po.iterrows():
        out.append(f"INSERT INTO product_offer (product_code, offer_code, is_actual) VALUES ({esc(r.get('PRODUCT'))}, {esc(r.get('OFFER'))}, {boolean(r.get('IS_ACTUAL'))});")
    out.append("")

    # --- PRODUCT CHANNEL ---
    pc = pd.read_excel(xls, 'product_channel')
    out.append("-- PRODUCT CHANNEL")
    for _, r in pc.iterrows():
        out.append(f"INSERT INTO product_channel (product_code, sms, phone, equila, viber, movix, movix_pro, smart_tv, movix_domru, my_domru, email, lm) VALUES ({esc(r.get('PRODUCT'))}, {boolean(r.get('SMS'))}, {boolean(r.get('PHONE'))}, {boolean(r.get('EQUILA'))}, {boolean(r.get('VIBER'))}, {boolean(r.get('MOVIX'))}, {boolean(r.get('MOVIX_PRO'))}, {boolean(r.get('SMART_TV'))}, {boolean(r.get('MOVIX_DOMRU'))}, {boolean(r.get('MY_DOMRU'))}, {boolean(r.get('EMAIL'))}, {boolean(r.get('LM'))});")
    out.append("")

    # --- CONTACT POLICY ---
    cpol = pd.read_excel(xls, 'contact_policy')
    out.append("-- CONTACT POLICY")
    for _, r in cpol.iterrows():
        out.append(f"INSERT INTO contact_policy (pp, category, products_list) VALUES ({esc(r.get('PP'))}, {esc(r.get('CATEGORY'))}, {esc(r.get('PRODUCTS'))});")
    out.append("")

    # --- CONTACT POLICY CHANNELS ---
    cpc = pd.read_excel(xls, 'contact_policy_channels')
    out.append("-- CONTACT POLICY CHANNELS")
    for _, r in cpc.iterrows():
        out.append(f"INSERT INTO contact_policy_channels (channel_code, external_id, is_actual) VALUES ({esc(r.get('CHANNEL'))}, {esc(r.get('ID'))}, {boolean(r.get('IS_ACTUAL'))});")
    out.append("")

    # --- PACKET CHANGES ---
    pch = pd.read_excel(xls, 'packet_changes')
    out.append("-- PACKET CHANGES")
    for _, r in pch.iterrows():
        cols = pch.columns.tolist()
        out.append(f"INSERT INTO packet_changes (economic_offer, internet, internet_iktv, internet_ktv, other) VALUES ({esc(r.get(cols[0]))}, {esc(r.get(cols[1]))}, {esc(r.get(cols[2]))}, {esc(r.get(cols[3]))}, {esc(r.get(cols[4]))});")
    out.append("")

    # --- OFFERS EXTERNAL (вне НБА) ---
    oe = pd.read_excel(xls, 'offers (вне НБА)')
    out.append("-- OFFERS EXTERNAL (вне НБА)")
    for _, r in oe.iterrows():
        eid_val = r.get('economic_id')
        if pd.isna(eid_val):
            continue
        out.append(f"INSERT INTO offers_external (economic_id, actual_phone, actual_push, actual_mail, actual_sms, actual_lm, actual_okc, product_code, offer_name, economic_offer, hardware_internet, hardware_internet_ownership, hardware_tv, hardware_tv_ownership, internet_tv_discount_abs, internet_tv_discount_pct, internet_tv_discount_period, segment_name) VALUES ({int(eid_val)}, {boolean(r.get('actual_phone'))}, {boolean(r.get('actual_push'))}, {boolean(r.get('actual_mail'))}, {boolean(r.get('actual_sms'))}, {boolean(r.get('actual_lm'))}, {boolean(r.get('actual_okc'))}, {esc(r.get('PRODUCT'))}, {esc(r.get('OFFER'))}, {esc(r.get('economic_offer'))}, {esc(r.get('hardware_internet'))}, {esc(r.get('hardware_internet_ownership'))}, {esc(r.get('hardware_tv'))}, {esc(r.get('hardware_tv_ownership'))}, {num(r.get('internet_tv_discount_abs'))}, {num(r.get('internet_tv_discount_pct'))}, {num(r.get('internet_tv_discount_period'))}, {esc(r.get('segment_name'))});")
    out.append("")

    result = "\n".join(out)
    with open('02_seed.sql', 'w', encoding='utf-8') as f:
        f.write(result)
    print(f"Generated 02_seed.sql ({len(out)} lines)")

if __name__ == '__main__':
    main()
