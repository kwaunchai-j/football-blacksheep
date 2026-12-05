-- headsup-seed.sql — หมวดตั้งต้นของเกม "ทายนักเตะบนหัว" ตามดีไซน์ mobile (10 หมวด · ฟรี 6 · เสียเหรียญ 4)
--
-- ⚠ ข้อมูลร่างโดย DEV เป็นค่าตั้งต้นให้เล่นได้ทันที — แอดมินตรวจ/แก้ชื่อ เพิ่ม/ลบนักเตะ และเปลี่ยนราคา/ฟรี-เสียเหรียญได้ที่หน้าแอดมิน
--   (แท็บ "ทายนักเตะบนหัว") ไม่ต้อง deploy · ราคา 50 เหรียญ/หมวด ผู้ใช้เคาะ 2026-11-24
-- รันซ้ำได้: นักเตะเพิ่มเมื่อ name_en ยังไม่มี · หมวดและแถวสินค้าใช้ ON CONFLICT DO NOTHING (ไม่ทับสิ่งที่แอดมินแก้ไปแล้ว)

-- 1) นักเตะ — เข้าตาราง entities กลาง (โหมด "ใครคือใคร" จะสุ่มใช้ร่วมได้ด้วย)
INSERT INTO entities (entity_type, name_en, name_th, category, difficulty)
SELECT 'player', v.en, v.th, 'นักเตะ', 'กลาง'
FROM (VALUES
  ('Wayne Rooney', 'เวย์น รูนีย์'), ('David Beckham', 'เดวิด เบ็คแฮม'), ('Ryan Giggs', 'ไรอัน กิกส์'),
  ('Paul Scholes', 'พอล สโคลส์'), ('Eric Cantona', 'เอริก คันโตนา'), ('Roy Keane', 'รอย คีน'),
  ('Bruno Fernandes', 'บรูโน แฟร์นันดึช'), ('Marcus Rashford', 'มาร์คัส แรชฟอร์ด'),
  ('Peter Schmeichel', 'ปีเตอร์ ไชมิเคิล'), ('Gary Neville', 'แกรี เนวิลล์'),
  ('Sergio Aguero', 'เซร์คิโอ อเกวโร'), ('Vincent Kompany', 'วินเซนต์ คอมปานี'), ('Phil Foden', 'ฟิล โฟเดน'),
  ('Rodri', 'โรดรี'), ('Yaya Toure', 'ยาย่า ตูเร่'), ('David Silva', 'ดาบิด ซิลบา'),
  ('Bernardo Silva', 'แบร์นาร์โด ซิลบา'), ('Ruben Dias', 'รูเบน ดิอาส'), ('Jack Grealish', 'แจ็ค กรีลิช'),
  ('Zinedine Zidane', 'ซีเนอดีน ซีดาน'), ('Thierry Henry', 'เธียร์รี อองรี'), ('Michel Platini', 'มิเชล พลาตินี'),
  ('Paolo Maldini', 'เปาโล มัลดีนี'), ('Roberto Baggio', 'โรแบร์โต บาจโจ'), ('Lev Yashin', 'เลฟ ยาชิน'),
  ('Kiatisuk Senamuang', 'เกียรติศักดิ์ เสนาเมือง'), ('Teerasil Dangda', 'ธีรศิลป์ แดงดา'),
  ('Chanathip Songkrasin', 'ชนาธิป สรงกระสินธ์'), ('Charyl Chappuis', 'ชาริล ชัปปุยส์'),
  ('Warachit Kanitsribampen', 'วรชิต กนิษฐ์ศรีบำเพ็ญ'), ('Sarach Yooyen', 'สรัช อยู่เย็น'),
  ('Tristan Do', 'ตริสตอง โด'), ('Kawin Thamsatchanan', 'กวิน ธรรมสัจนันท์'), ('Supachai Chaided', 'ศุภชัย ใจเด็ด'),
  ('Karim Benzema', 'การีม เบนเซมา'), ('Sergio Ramos', 'เซร์คิโอ รามอส'), ('Andres Iniesta', 'อันเดรส อีเนียสตา'),
  ('Xavi Hernandez', 'ชาบี เอร์นันเดซ'), ('Raul Gonzalez', 'ราอุล กอนซาเลซ'), ('Iker Casillas', 'อิเกร์ กาซิยาส'),
  ('Antoine Griezmann', 'อ็องตวน กรีซมันน์'), ('Vinicius Junior', 'วินิซิอุส จูเนียร์'),
  ('Jude Bellingham', 'จู๊ด เบลลิงแฮม'), ('Gareth Bale', 'แกเร็ธ เบล'),
  ('Bukayo Saka', 'บูกาโย ซากา'), ('Son Heung-min', 'ซน ฮึง-มิน'), ('Frank Lampard', 'แฟรงค์ แลมพาร์ด'),
  ('Steven Gerrard', 'สตีเวน เจอร์ราร์ด'), ('Alan Shearer', 'อลัน เชียเรอร์'), ('Didier Drogba', 'ดิดิเยร์ ดร็อกบา'),
  ('Eden Hazard', 'เอเดน อาซาร์'), ('Martin Odegaard', 'มาร์ติน เออเดการ์ด'), ('Declan Rice', 'เดคลัน ไรซ์'),
  ('Cole Palmer', 'โคล พาลเมอร์'),
  ('Virgil van Dijk', 'เวอร์จิล ฟาน ไดค์'), ('Fernando Torres', 'เฟร์นันโด ตอร์เรส'), ('Kenny Dalglish', 'เคนนี ดัลกลิช'),
  ('Jamie Carragher', 'เจมี คาร์ราเกอร์'), ('Roberto Firmino', 'โรแบร์โต ฟีร์มีโน'),
  ('Trent Alexander-Arnold', 'เทรนต์ อเล็กซานเดอร์-อาร์โนลด์'), ('Alisson Becker', 'อลิสซง เบ็คเกอร์'),
  ('Xabi Alonso', 'ชาบี อลอนโซ'),
  ('Carles Puyol', 'การ์เลส ปูโยล'), ('Gerard Pique', 'เจราร์ด ปิเก้'), ('Sergio Busquets', 'เซร์คิโอ บุสเก็ตส์'),
  ('Robert Lewandowski', 'โรแบร์ต เลวานดอฟสกี'), ('Pedri', 'เปดรี'), ('Lamine Yamal', 'ลามีน ยามาล'),
  ('Thomas Muller', 'โธมัส มุลเลอร์'), ('Manuel Neuer', 'มานูเอล นอยเออร์'), ('Miroslav Klose', 'มิโรสลัฟ โคลเซอ'),
  ('Michael Ballack', 'มิชาเอล บัลลัค'), ('Marco Reus', 'มาร์โก รอยส์'),
  ('Bastian Schweinsteiger', 'บัสเทียน ชวายน์ชไตเกอร์'), ('Jamal Musiala', 'จามาล มูเซียลา'),
  ('Toni Kroos', 'โทนี โครส'), ('Mesut Ozil', 'เมซุต เอซิล'), ('Gerd Muller', 'แกร์ด มุลเลอร์'),
  ('Park Ji-sung', 'พัก จี-ซอง'), ('Shinji Kagawa', 'ชินจิ คางาวะ'), ('Keisuke Honda', 'เคซุเกะ ฮอนดะ'),
  ('Takefusa Kubo', 'ทาเคฟูสะ คุโบะ'), ('Kaoru Mitoma', 'คาโอรุ มิโตมะ'), ('Hidetoshi Nakata', 'ฮิเดโตชิ นากาตะ'),
  ('Kim Min-jae', 'คิม มิน-แจ'), ('Lee Kang-in', 'อี คัง-อิน'), ('Wataru Endo', 'วาตารุ เอ็นโดะ'),
  ('Ali Daei', 'อาลี ดาอี'), ('Kazuyoshi Miura', 'คาซูโยชิ มิอุระ')
) AS v(en, th)
WHERE NOT EXISTS (SELECT 1 FROM entities e WHERE lower(e.name_en) = lower(v.en));

-- 2) หมวด — is_free ตามดีไซน์ (ฟรี 6: manu city legend thai laliga epl · เสียเหรียญ 4: lfc barca bundes asia)
INSERT INTO headsup_categories (code, name_th, subtitle, is_free, sort_order, kit_color, trim_color, skin_color, hair_color, hair_style, shirt_no) VALUES
  ('manu',    'นักเตะแมนยู',        'ปีศาจแดง',               true,  1, '#c8333b', '#f2f2f2', '#f1c7a5', '#3a2618', 'spiky',  7),
  ('city',    'นักเตะแมนซิตี้',     'เรือใบสีฟ้า',            true,  2, '#7fb8dc', '#14243a', '#e8b98f', '#e3c06a', 'long',   9),
  ('legend',  'นักเตะตำนาน',        'ยุคทองฟุตบอลโลก',        true,  3, '#d6a44a', '#17181c', '#8d5a3b', '#1d1d1d', 'afro',  10),
  ('thai',    'ทีมชาติไทย',         'ช้างศึก',                true,  4, '#2f4ea8', '#f2f2f2', '#e0ad84', '#111111', 'short', 18),
  ('laliga',  'ลาลีกา',             'สเปน',                   true,  5, '#eceef2', '#c9a227', '#f4cfb0', '#6b4423', 'short',  5),
  ('epl',     'พรีเมียร์ลีก',       'ทุกทีมในอังกฤษ',         true,  6, '#6b3fa0', '#7fe0b0', '#b5774f', '#2b1a10', 'mohawk',11),
  ('lfc',     'นักเตะลิเวอร์พูล',   'หงส์แดง',                false, 7, '#a8141d', '#f6d36b', '#c98e66', '#1d1d1d', 'afro',  11),
  ('barca',   'นักเตะบาร์เซโลนา',   'บลูกรานา',               false, 8, '#a50044', '#f2c230', '#f1c7a5', '#2b1a10', 'long',  10),
  ('bundes',  'บุนเดสลีกา',         'เยอรมนี',                false, 9, '#1f1f1f', '#e2c044', '#f4cfb0', '#d9b26b', 'spiky',  9),
  ('asia',    'ดาวเตะเอเชีย',       'ญี่ปุ่น เกาหลี และอื่นๆ', false,10, '#2a9d8f', '#f2f2f2', '#e8b98f', '#111111', 'short',  7)
ON CONFLICT (code) DO NOTHING;

-- 3) หมวดที่เสียเหรียญ → แถวสินค้า (ปลดถาวร ซื้อได้ครั้งเดียว) ราคา 50 เหรียญ
-- guest_allowed = true เสมอ (design.md IT-8 · plan.md T-1503): บนฐานใหม่ seed รันหลัง 0002 คำสั่ง UPDATE ใน migration จึงไม่เห็นแถวเหล่านี้
INSERT INTO item_catalog (code, name_th, price_coins, repeatable, guest_allowed)
SELECT 'headsup_cat_' || c.code, 'หมวดทายนักเตะ: ' || c.name_th, 50, false, true
FROM headsup_categories c WHERE NOT c.is_free
ON CONFLICT (code) DO NOTHING;

-- 4) นักเตะในแต่ละหมวด (ชื่ออังกฤษ → entity) — หมวดซ้อนกันได้
INSERT INTO headsup_category_players (category_id, entity_id)
SELECT c.id, e.id
FROM (VALUES
  ('manu','Wayne Rooney'),('manu','Cristiano Ronaldo'),('manu','David Beckham'),('manu','Ryan Giggs'),('manu','Paul Scholes'),
  ('manu','Eric Cantona'),('manu','Roy Keane'),('manu','Bruno Fernandes'),('manu','Marcus Rashford'),('manu','Peter Schmeichel'),('manu','Gary Neville'),
  ('city','Erling Haaland'),('city','Kevin De Bruyne'),('city','Sergio Aguero'),('city','Vincent Kompany'),('city','Phil Foden'),
  ('city','Rodri'),('city','Yaya Toure'),('city','David Silva'),('city','Bernardo Silva'),('city','Ruben Dias'),('city','Jack Grealish'),
  ('legend','Pelé'),('legend','Diego Maradona'),('legend','Johan Cruyff'),('legend','Zinedine Zidane'),('legend','Ronaldo Nazário'),
  ('legend','Ronaldinho'),('legend','Thierry Henry'),('legend','Franz Beckenbauer'),('legend','Michel Platini'),
  ('legend','Paolo Maldini'),('legend','Roberto Baggio'),('legend','Lev Yashin'),('legend','Romário'),
  ('thai','Kiatisuk Senamuang'),('thai','Teerasil Dangda'),('thai','Chanathip Songkrasin'),('thai','Theerathon Bunmathan'),
  ('thai','Charyl Chappuis'),('thai','Supachok Sarachat'),('thai','Warachit Kanitsribampen'),('thai','Sarach Yooyen'),
  ('thai','Tristan Do'),('thai','Kawin Thamsatchanan'),('thai','Supachai Chaided'),
  ('laliga','Lionel Messi'),('laliga','Karim Benzema'),('laliga','Luka Modrić'),('laliga','Sergio Ramos'),('laliga','Andres Iniesta'),
  ('laliga','Xavi Hernandez'),('laliga','Raul Gonzalez'),('laliga','Iker Casillas'),('laliga','Antoine Griezmann'),
  ('laliga','Vinicius Junior'),('laliga','Jude Bellingham'),('laliga','Gareth Bale'),
  ('epl','Mohamed Salah'),('epl','Harry Kane'),('epl','Bukayo Saka'),('epl','Son Heung-min'),('epl','Frank Lampard'),
  ('epl','Steven Gerrard'),('epl','Alan Shearer'),('epl','Didier Drogba'),('epl','Eden Hazard'),('epl','Martin Odegaard'),
  ('epl','Declan Rice'),('epl','Cole Palmer'),
  ('lfc','Steven Gerrard'),('lfc','Mohamed Salah'),('lfc','Virgil van Dijk'),('lfc','Sadio Mané'),('lfc','Luis Suárez'),
  ('lfc','Fernando Torres'),('lfc','Kenny Dalglish'),('lfc','Jamie Carragher'),('lfc','Roberto Firmino'),
  ('lfc','Trent Alexander-Arnold'),('lfc','Alisson Becker'),('lfc','Xabi Alonso'),
  ('barca','Lionel Messi'),('barca','Xavi Hernandez'),('barca','Andres Iniesta'),('barca','Ronaldinho'),('barca','Neymar'),
  ('barca','Luis Suárez'),('barca','Carles Puyol'),('barca','Gerard Pique'),('barca','Sergio Busquets'),
  ('barca','Robert Lewandowski'),('barca','Pedri'),('barca','Lamine Yamal'),
  ('bundes','Robert Lewandowski'),('bundes','Thomas Muller'),('bundes','Manuel Neuer'),('bundes','Miroslav Klose'),
  ('bundes','Michael Ballack'),('bundes','Marco Reus'),('bundes','Bastian Schweinsteiger'),('bundes','Jamal Musiala'),
  ('bundes','Harry Kane'),('bundes','Toni Kroos'),('bundes','Mesut Ozil'),('bundes','Gerd Muller'),
  ('asia','Son Heung-min'),('asia','Park Ji-sung'),('asia','Shinji Kagawa'),('asia','Keisuke Honda'),('asia','Takefusa Kubo'),
  ('asia','Kaoru Mitoma'),('asia','Hidetoshi Nakata'),('asia','Kim Min-jae'),('asia','Lee Kang-in'),('asia','Wataru Endo'),
  ('asia','Ali Daei'),('asia','Kazuyoshi Miura')
) AS m(code, en)
JOIN headsup_categories c ON c.code = m.code
JOIN entities e ON lower(e.name_en) = lower(m.en)
ON CONFLICT DO NOTHING;
