# Spacetime Lab - Alpha 0.4.0

## Osvetljenje planeta od zvezda

U inspektoru zvezde dostupni su **Ray tracing · osvetljenje planeta** i
**Intenzitet svetlosti · ×** (0–10.000, početno 1). Nove zvezde imaju osvetljenje
uključeno. Gašenje izvora ili intenzitet 0 uklanja njegov doprinos planetama,
ali ne gasi proceduralnu površinu i koronu zvezde.

Ovo je direktno osvetljenje sa pravolinijskim zracima za proveru senke prema
centru izvora, ne path tracing sa višestrukim odbijanjem ili gravitacionim
savijanjem zraka. Energija opada sa kvadratom udaljenosti; boja zvezde boji
osvetljenu stranu planete. Intenzitet je relativna vizuelna mera, ne snaga u
vatima. Podrazumevano osvetljenje scene uvek ostaje uključeno; svetlost zvezda
se dodaje preko njega kao detalj. Senke zaklanjaju samo dodatnu svetlost zvezde,
ne osnovno osvetljenje, jednako u 2D i 3D prikazu.

2D i 3D koriste istu geometriju fizičkih sfera za senke, nezavisno od zuma i
minimalne veličine prikaza. Za svaku planetu računaju se do 8 najjačih izvora
i do 32 potencijalna zaklanjajuća tela. 3D proverava senke u fragment shaderu;
2D kešira osvetljene diskove i obnavlja ih pri promeni scene ili svetla.

## Bojenje vremena i izgled zvezda

TIME COLOR GRADIENT sada nudi četiri palete, obrtanje redosleda boja,
kontinualni prelaz ili 5/10/20 pojaseva, širinu adaptivnog logaritamskog raspona
i donju/gornju granicu istaknutog dela gradijenta. Pregled boja prati podešavanja.
Dugme „Prikaži boje vremena na svim mrežama” uključuje bojenje gravitacionim
poljem i za ravni i za Full 3D. Reset vraća početni gradijent.

Svi pogledi koriste zajedničku funkciju bojenja deficita brzine sata `1 − α`.
Adaptivna skala je relativna sceni; za poređenje različitih scena treba ostaviti
istu fiksnu osetljivost. Granice 0–1 označavaju deo gradijenta, ne sekunde.
Podešavanja izgleda ne menjaju fizički proračun sata.

Zvezde imaju proceduralnu narandžasto-žutu površinu sa granulacijom i pegama,
svetlijim rubom i nepravilnim nitima korone. Višeslojni šum kontroliše i boju
i intenzitet emisije. 3D koristi prostorni proceduralni šum i providni oreol uz proveru
dubine; 2D koristi keširanu teksturu projektovanu na disk sfere, sa istim tipom
šuma i paletom tela. To je estetska ilustracija, ne simulacija solarne plazme.

## Laser i prstenasti meni

**Space** otvara meni; desni taster miša služi za kontrolu pogleda. Planeta ima
ikonicu Saturna, daljinometar ikonicu lenjira, a šesti alat je **Laser**.

Laser se postavlja u dva klika u 2D ili 3D: izvor, zatim tačka smera. Zrak
nastavlja dalje od druge tačke. Klik na izvor ili tačku smera daje gizmo za
pomeranje u prostoru. Debljina crvene linije podešava se u inspektoru (0,5–6 px).
Laser se prikazuje i u ravanskom i u Full 3D režimu; Delete uklanja ceo laser.

Putanja koristi približan optički indeks `n = 1 + Σ(rs/r)` i adaptivno
integrisanje smera. U slabom polju daje skretanje `2rs/b = 4GM/(c²b)`;
[referenca za slabo polje](https://icc.dur.ac.uk/~tt/Lectures/Galaxies/TeX/lec01/node101.html).
Više statičkih tela se sabira približno; jako polje nije tačno rešenje
relativističkih geodezika i inspektor ga označava kao ilustraciju. Površine tela
su neprozirne; trag staje pri udaru ili dolasku do horizonta.

Beskonačnost se numerički prikazuje integracijom do 1000 puta obuhvata scene i
izvora, pa dugim nastavkom izlaznog pravca. Postoji limit od 6000 koraka; njegovo
dostizanje se prikazuje u inspektoru. Vizuelno preslikavanje mreže primenjuje se
tek na izračunatu putanju, jednako u svim pogledima: množilac deformacije ne
menja fizički proračun zraka.

## Prečice za viewport

- **Tab** menja prikaz između 2D i 3D.
- U 3D prikazu, **Shift+1** uključuje Full grid, a **Shift+2** ravni.
- U 3D prikazu, **Ctrl+1 / Ctrl+2 / Ctrl+3** uključuje ili isključuje
  horizontalnu XY, frontalnu XZ i profilnu YZ ravan. Full grid ostaje nepromenjen;
  vidljivost ravni se vidi kada pređeš na prikaz ravni.

Prečice ne reaguju tokom unosa u polja ili dok je otvorena potvrda radnje.
Obični tasteri **1–7** i dalje otvaraju menije u lajsni.

## Delete i odvojeni shaderi

Taster **Delete** uklanja selektovano telo, sat ili daljinometar. Kada je izabrana
tačka A ili B, briše se ceo daljinometar. Prečica ne reaguje tokom unosa u polje.

U panelu **GRID SHADER** prekidač **Ravni / Full 3D** bira podešavanja i odgovarajuću
3D mrežu. Svaki shader pamti svoj izgled i ima zasebno dugme za resetovanje.
Full 3D sada nudi debljinu, neprozirnost, svetlinu, slabljenje sa udaljenošću,
vidljivost i prored sporednih linija, razmak glavnih linija, izbor pravaca i
bojenje prema polju ili jednom bojom. Za manje vizuelne gužve smanji vidljivost
sporednih linija ili povećaj njihov prored. Ove postavke menjaju samo prikaz.

## Instrumenti i postavljanje u 3D

U 3D koristi desni klik i izaberi planetu, zvezdu, crnu rupu, sat ili daljinometar.
Postavljanje uključuje horizontalnu XY ravan i skriva XZ i YZ; objekti se
postavljaju na Z=0. Uključen SNAP pokazuje nišan na projektovanom čvoru mreže,
uključujući koordinatni početak. Klik i nišan koriste isti izbor čvora.

Sat i daljinometar su vidljivi i selektabilni u oba režima. Daljinometar se
postavlja sa dva klika. Plava isprekidana linija čuva njegovu neutralnu putanju,
a zlatna prati isto vizuelno polje deformacije kao mreža. Legenda je prikazana
u viewportu. Promena tela odmah osvežava krivu u 2D i 3D.

Zlatna putanja je ilustracija preslikavanja koordinatnog segmenta, ne izračunata
geodezika. Brojčana sopstvena dužina u inspektoru i dalje se računa integracijom
metrike duž zadate koordinatne prave, nezavisno od vizuelnog množioca.

## Objedinjena deformacija i vidljivost ravni

Ova izmena zamenjuje ranije, različite konvencije deformacije opisane u istoriji ispod. Sva tri prikaza sada koriste isto regularizovano radijalno polje pomeraja ka izvorima, računato iz neutralnih koordinata. Udaljeni izvori imaju pomeraj koji teži nuli; uklonjen je Flamm-inspirisan profil koji je na velikom rastojanju menjao smer i rastao. Više izvora se kombinuje bez zavisnosti od redosleda dodavanja. 2D prikazuje ortografske projekcije istog polja kao 3D.

Ovo je ilustrativno preslikavanje, ne egzaktna prostorna metrika niti puni numerički GR solver. Kada je telo tačno u ravni, deformacija je u toj ravni; nema proizvoljnog iskakanja u normalnom smeru. Fizički proračuni satova i sopstvenih rastojanja ostaju odvojeni od vizuelnog množioca.

Oko uz XY, XZ i YZ uključuje i isključuje odgovarajuću ravan i njene selektabilne čvorove. Izbor se pamti pri prebacivanju vrste 3D mreže tokom sesije. Volumetrijska mreža i 2D pogledi se ne skrivaju ovim kontrolama.

Scale sada vraća i prvobitnu eksplicitnu masu kada se povlačenje vrati na početni prečnik, a odbija dimenzije koje bi proizvele beskonačnu masu.

## Ispravka skaliranja

- `UNIT SCALE` preračunava kamere u sva tri 2D pogleda i u 3D, pa promena jedinice čuva kadar, fizičke dimenzije i pozicije tela. Donje polje, desni panel i plutajući panel ostaju sinhronizovani.
- `U` uključuje skaliranje prečnika. Povlačenje žutog prstena od centra uvećava telo, a prema centru ga smanjuje; prelazak preko centra ne počinje ponovo da ga uvećava. Prsten prati promenu i prikazuje faktor i stvarni prečnik u kilometrima.
- `Esc`, prekid pointer događaja ili gubitak fokusa prozora poništavaju aktivno skaliranje i vraćaju prečnik i masu. Otpuštanje tastera miša potvrđuje promenu. Kamera miruje tokom skaliranja.
- Minimalna veličina tela u pikselima i dalje služi vidljivosti: veoma malo telo može ostati iste veličine na ekranu dok se fizički prečnik menja. Stvarni prečnik vidi se uz prsten i u inspektoru.
- Provera: `node --test tests/*.test.js`, uključujući očuvanje kadra i selekcije pri promeni jedinica i prekide skaliranja u 2D i 3D.

- **Full 3D** smanjuje intenzitet udaljenih linija, naglašava glavne podeoke i zadržava boje dilatacije vremena.
- **XY · XZ · YZ** prikazuje tri deformisane ravni. Klikom na presek linija otvara se isti inspektor kao u 2D. Alt + klik daje prednost čvoru prekrivenom telom.
- **U** uključuje skaliranje izabranog tela. Prevuci žuti prsten da promeniš prečnik. **U** vraća ručice za pomeranje. **Esc** izlazi iz skaliranja i poništava aktivno prevlačenje.
- Reset scene prilagođava 2D kamere kada se njihova platna vide i odlaže gradnju 3D mreže do povratka u 3D.

## Ispravka 0.3.5 — 3D mreža se savija ka nebeskom telu

- **Ravanska 3D mreža:** ispravljen je znak Flamm-inspirisanog profila. Kod tela na ravni XY prikaz deformacije je sada orijentisan prema +Z, odnosno vidljivoj strani tela sa podrazumevane kamere; za tela ispod ravni profil je okrenut prema -Z. Nema prekida na granicama mreže. Ogledalski profil predstavlja istu unutrašnju 2D geometriju; smer prikaza je konvencija, a ne smer apsolutnog gravitacionog „povlačenja“ prostora.
- **Full 3D volumetrijska mreža:** prethodni renderer je dodavao radijalni pozitivan pomak (čvorovi su odlazili _od_ izvora). Sada koristi zaseban glatki radijalni preslikavač _ka_ izvoru, bez ukrštanja susednih čvorova kod jednog sfernog izvora. Uticaj se smanjuje sa rastojanjem, ali se ne prekida na ivici prikazane mreže. Radijalni pomak ka centru nužno ne može biti veći od početnog rastojanja ako želimo da zadržimo redosled čvorova.
- **2D prikaz nije promenjen.** Nije promenjen ni matematički proračun satova, proper rastojanja ili metričkog viška. Množilac i dalje deluje isključivo na ilustraciju.
- `tests/3d-bend-direction.test.js` dodaje testove smera u oba 3D režima, monotonosti, ponašanja daleko od mreže i nezavisnosti fizičkih rezultata.
- Testirano: 41/41 automatskih testova. Ne tvrdimo da vizuelna deformacija predstavlja jedinstveno fizičko pomeranje prostora: numerička opšta relativnost za više tela nije implementirana.

## Ispravka 0.3.4 — geometrijski korektan 3D gizmo

- X, Y i Z strelice su sada **stvarne međusobno ortogonalne prostorne ose**: svaka strelica je projekcija odgovarajuće 3D ose koristeći istu kameru i perspektivnu matricu kao ostatak scene.
- Uklonjeno je zasebno normalizovanje svake strelice na istih 96 piksela i proizvoljni fallback pravac kada osa gleda ka kameri. Ovakav fallback je ranije stvarao lažan ugao i utisak da ose nisu pod pravim uglom.
- Nova početna kamera koristi izometrijski pogled iz pravca (+X,+Y,+Z). Tri međusobno ortogonalne ose se na ekranu prikazuju sa uglovima približno 120°, što je ispravno za taj pogled. **Na 2D projekciji nije moguće zahtevati sva tri ugla od 90°**.
- Veličina gizma ostaje nezavisna od zooma: zajednička world dužina strelica izvedena je iz dubine i visine viewporta. Pri rotaciji kamere svaka osa se prirodno skraćuje zbog perspektive. Osa koja gleda direktno u kameru postaje mali kružni end-on marker, a ne strelica usmerena proizvoljno.
- Prevlačenje osa ostaje aktivno, uključujući end-on marker (pomeranje miša nagore/nadole duž ose pogleda). 2D gizmo i Snap nisu menjani.
- Testiranje: `npm test` i `python tools/test_gizmo_browser.py`; WebGL2 GPU render nije dostupan u automatizovanom okruženju, pa se kompletan grafički render ne može garantovati.

## Izmene u verziji 0.3.3

- Uklonjena tvrda granica deformacije čvorova (`R × 0,45`), nagli prekid uticaja na `3R` i ograničavanje visine 3D površine na `0,65R`.
- U 2D i (do verzije 0.3.4) volumetrijskom 3D prikazu se koristilo glatko, matematički izvedeno radijalno preslikavanje zasnovano na regularizovanom radijalnom metričkom višku. Radijalni razmaci za jedno sferno telo ostaju monotoni čak i pri velikom vizuelnom množiocu, a čvorovi mogu završiti izvan originalnih granica mreže.
- Ravanski 3D profil zasniva se na Flammovom profilu bez odsecanja na referentnom poluprečniku; jaka amplituda samo se glatko sažima funkcijom `asinh`, bez tvrdog plafona.
- Daleki objekti nastavljaju da utiču na deformaciju vidljive mreže; GPU far-plane uzima u obzir koordinate deformisane mreže radi izbegavanja odsecanja u 3D.
- Pretraga čvorova za selekciju i Snap koristi sve stvarne prikazane pozicije, umesto uskog susedstva oko neutralnih koordinata; to je neophodno kod velikih deformacija. Pozicije čvorova se keširaju.
- Metrički rezultati satova, daljinometra i čvorova ostaju u fizičkim jedinicama i potpuno nepromenjeni vizuelnim množiocem. Radijalni _vizuelni_ prikaz je matematička konvencija sa regularizacijom blizu izvora, ne jedinstven fizički pomeraj čvora u opštoj relativnosti.

## Izmene u verziji 0.3.2

- `SNAP` u 2D uvek prepoznaje `(0, 0, 0)` kao poseban cilj, čak i kada kroz koordinatni početak ne prolazi nijedna linija ili čvor podešene mreže. Važi za postavljanje novih tela i pomeranje gizma po osama.
- Selektovani 2D čvor pokazuje neutralnu poziciju **P₀**, prikazanu poziciju **Pᵥ**, i isprekidanu strelicu između njih. Strelica predstavlja vizuelnu vezu referentnog i prikazanog položaja, a ne fizičko kretanje tokom vremena.
- Inspektor prikazuje **metrički višak radijalne sopstvene dužine u km**, bez množioca prikaza. Za jedno sferno telo, izvan tela/horizonta, koristi egzaktan spoljašnji Švarcšildov radijalni integral; za više tela aproksimaciju slabog polja. Izabrana referentna sfera je eksplicitno prikazana. Ovo je fizički smislena mera zakrivljenosti, ne koordinatno nezavisan „pomeraj čvora“ (takav pomeraj u opštoj relativnosti nije jedinstveno definisan).
- I dalje se odvojeno prikazuje pojačani **vizuelni pomak** podložan množiocu. Ni fizička metrička mera ni sat ne zavise od koeficijenta vizuelne deformacije.

# SPACETIME LAB · interaktivni prototip 0.3.0

Naučni 2D/3D WebGL prototip sa praznom početnom scenom, instrumentima za merenja, gravitacionim uticajima i urednikom scene. Korisnik sam dodaje objekte.

## Najlakše probanje

Otvorite `demo-standalone.html` dvoklikom u Chromeu ili Edgeu. Ceo kod i CSS nalaze se u jednom fajlu, bez interneta i bez instalacije. Potrebna je WebGL2 podrška.

## Pokretanje modularne verzije

Nema npm paketa, build sistema ni spoljašnjih biblioteka. Potreban je moderan browser sa WebGL2 i mali lokalni HTTP server zbog ES modula.

1. Raspakujte ZIP.
2. Otvorite terminal u folderu `spacetime-lab`.
3. Pokrenite `python -m http.server 8080` (na Windowsu može `py -m http.server 8080`).
4. U browseru otvorite `http://localhost:8080`.

Ako je port 8080 zauzet, koristite drugi port (npr. 8000) u obe komande i URL-u.

## Kontrole

- Gore **2D** prikazuje tri fiksne ortografske ravni kroz 0,0,0; dugme ⤢ u okviru panela uvećava jedan pogled.
- Gore **3D** prikazuje WebGL sfere sa Blinn–Phong svetlom i izabranu vrstu mreže.
- **Space** otvara radijalni meni; objekti, sat i daljinometar se postavljaju klikom u TOP (XY), sa Z=0.
- U 2D, **točkić** zumira, **desni/srednji taster + prevlačenje** pomera pogled, gizmo crvena/zelena/plava strelica pomera selektovano telo.
- U 3D, **desni taster + miš** okreće pogled, **WASD** pomera, **Q/E** spušta/podiže kameru, **Shift** privremeno ubrzava kretanje 4×; brzina WASD kamere se podešava u desnom meniju CAMERA / NAVIGATION klizačem ili direktnim unosom broja, **točkić** pomera kameru napred/nazad.
- Klik na objekat otvara levi inspektor. Klik na čvor u 2D prikazuje koordinatu, vizuelni pomak i protok vremena.
- **1–7** na vrhu tastature ili numeričkoj tastaturi otvaraju/zatvaraju plutajuće kopije panela: **1** Objekti, **2** Kamera, **3** Geometrija mreže, **4** Render i razmera, **5** Boja vremena, **6** Model i ograničenja, **7** Izgled mreže. Menije možete prevlačiti za naslov. Esc zatvara poslednji otvoren. Prečice ne reaguju dok kucate u polju za unos.
- **UNIT SCALE** u donjoj traci je direktno polje za unos: `1 u = ... km`. Unesite novu vrednost i pritisnite Enter ili napustite polje; vrednost se sinhronizuje sa kontrolom RENDER & SCALE u desnom/mini panelu. Brojevi koriste zapis `1.234,56`.
- **SNAP** postoji samo u 2D režimu, dole desno u viewportu. Uključite ga da se prilikom dodavanja objekata i instrumenata u TOP pogledu izabere najbliže vidljivo presecište linija mreže. Pri pomeranju selektovanog tela pomoću gizmo osa, koordinata duž pomerane ose skače po čvorovima iste mreže. Snap ne menja fizički proračun.
- U 3D viewportu postoji poseban prekidač **Ravanska / Full 3D** (volumetrijska mreža); povezan je sa menijem RENDER & SCALE.
- Desno: lista objekata sa pojedinačnim dugmetom kante pored svakog tela, sata i daljinometra; uređivanje mreže, razmera, gradijenta i scene. Dole: množioc deformacije, fizički model i jedinica razmere.

## Važna ograničenja i fizika

**Ovo je testabilan, funkcionalan prototip, nije validirani puni numerički GR solver.**

- Za jedno izolovano, sferno i nerotirajuće telo, izvan tela, stopa idealizovanog statičkog sata koristi spoljašnju Švarcšildovu formulu α=√(1-rs/r). Radijalna sopstvena dužina koristi Švarcšildovu prostornu metriku u odabranom vremenskom preseku.
- Za više tela, satovi koriste **aproksimaciju slabog polja** α≈√(1+2Φ/c²) i dužine γij≈(1-2Φ/c²)δij. Posebno blizu horizonata ovaj model može biti nevažeći.
- Merenje dužine je duž **zadate prave u koordinatnom prostoru** (Simpsonova integracija), a ne globalno najkraća geodezika.
- Pomeranje čvorova je koordinatno i vizuelno odabrano preslikavanje zasnovano na gravitacionim skalama, **ne jedinstveno fizičko pomeranje u relativnosti**. Flammov profil u 3D nije egzaktno ugrađivanje proizvoljne višemasene geometrije. Brojevi za pomeraj su označeni kao vizuelni, a množioc ne utiče na satove ni daljinometar.
- Zemaljski referentni sat je približan: korekcija rotacije na ekvatoru ~465,1 m/s i potencijal objekata u sceni, bez potpunog geoidnog, dinamičkog i multipolnog modela.
- **Numerical GR** izbor postoji, ali puni numerički solver Ajnštajnovih jednačina NIJE implementiran; aplikacija vidljivo obaveštava da nastavlja prikaz rezultata praktičnog GR modela. Ne predstavljamo rezultate kao puni numerički GR.
- Fizički rezultati koriste JavaScript `Number` (IEEE 754 double). U ekstremnim slučajevima korisnik mora računati sa numeričkim ograničenjima.
- **Početna scena je prazna.** Ne postoje unapred postavljena tela i nema orbitalne simulacije. Modul `ephemeris.js` ostaje u izvornom kodu kao neaktivan primer astronomskih parametara za eventualni budući razvoj, ali se u aplikaciji ne učitava.
- Prototip ne poseduje čuvanje niti izvoz unutar aplikacije, prema dogovoru.

## Izvori podataka

- NASA/JPL Approximate Positions of the Planets: https://ssd.jpl.nasa.gov/planets/approx_pos.html
- NASA/JPL Planetary Physical Parameters: https://ssd.jpl.nasa.gov/planets/phys_par.html
- NASA Planetary Fact Sheet: https://nssdc.gsfc.nasa.gov/planetary/factsheet/

## Razvoj

Jednostavni nativni ES moduli, bez zavisnosti: `ephemeris.js`, `physics.js`, `math.js`, `render2d.js`, `render3d.js`, `app.js`. Unapređenje prema punoj numeričkoj relativnosti je budući odvojeni istraživački projekt, nije skriveno implementirano.

Testovi: `node --test tests/*.test.js`.

## Ispravka 0.2.0 — 3D viewport

Popravljena funkcija `V.cross` u `src/math.js`: vektorski proizvod sada vraća tri komponente. U verziji 0.1 nedostajala je treća, zbog čega je matrica 3D kamere sadržala `NaN` i 3D viewport prikazivao samo tamnu pozadinu. Dodat `tests/camera.test.js` koji sprečava regresiju. Verifikovano prikazivanje 3D površine, volumetrijske mreže i prebacivanje 2D/3D u Chromium browseru.

## Ispravke 0.2.0 — 3D stabilnost i navigacija

- Ispravljen obrnuti smer zumiranja točkićem miša; zumiranje je relativno na cilj kamere.
- Dinamičke near/far ravni perspektive umesto ekstremnog odnosa 0,01 / 10.000.000 koji uzrokuje greške dubinskog bafera i seckanje mreže/sfera.
- Uveden **Fokus na selekciju** (F, dugme u levom inspektoru ili dvoklik na 3D telo). Fokus radi i za udaljene planete. Dugme u vrhu vraća pogled na početak scene.
- Sfere se renderuju pre poluprovidne mreže; mreža više ne upisuje dubinu preko sfera. Gizmo ose se crtaju uvek vidljive.
- Popravljena 3D gustina mreže da zaista koristi izabran paran broj linija do 64, uz kontrolu segmentacije radi performansi.
- Mrežni verteksi ostaju u 64-bitnim brojevima sve do konverzije u koordinatni sistem relativan na kameru, čime se izbegava prerano gubljenje preciznosti.
- Kešira se GPU buffer mreže i ažurira samo kada se promeni kamera ili mreža, umesto svakog frejma.
- Dodate 3D oznake tela, vidljiva selekcija i pokušaj oporavka pri gubitku WebGL konteksta.
- Testovi: `node --test tests/*.test.js` (14 testova).

### Provera prikaza

U ovom okruženju WebGL hardverski/software browser prikaz nije dostupan za pouzdanu vizuelnu proveru. Validirana je logika kamera/mreže preko automatizovanih testova, ali realni 3D prikaz treba proveriti na računaru korisnika.

## Ispravke 0.2.1 — čišćenje scene i WASD brzina

- **Očisti scenu** više ne koristi `window.confirm()` koji pojedini ugrađeni browseri automatski odbacuju. Umesto toga prikazuje se dijalog unutar aplikacije sa dugmadima Otkaži / Očisti scenu. Potvrđeno brisanje uklanja nebeska tela, satove, daljinometre i selekciju, a zadržava neutralnu mrežu. Položaj kamere se vraća prema centru mreže.
- Početni Sunčev sistem više nije deo scene; dugme za vraćanje Sunčevog sistema je uklonjeno u 0.2.2.
- Desni meni dobija **CAMERA / NAVIGATION** sa logaritamskim klizačem brzine WASD (0,01–10.000 jedinica/s) i poljem za precizan unos sa decimalnim zarezom. Podrazumevano 85 jedinica/s. Shift privremeno daje 4× brzinu.
- Zumiranje točkićem, fokusiranje na telo i ⤢ više ne prepisuju brzinu koju je korisnik podesio. Nema trajnog čuvanja opcije, u skladu sa dogovorom.
- Testirano u Chromium-u: oba dijaloga (uključujući Otkaži/Escape), brisanje i vraćanje scene, WASD/Q/E logika i Shift, brzina preko oba ulaza, promena 2D/3D, fokus i zoom; `python tools/test_controls_browser.py`. WebGL rendering u automatizovanom UI testu koristi zamenski GPU kontekst, pa vizuelni GPU rezultat i dalje treba proveriti na korisnikovom računaru.

## Izmene 0.2.2 — lista objekata, 2D naslovi i prazna scena

- Aplikacija se po otvaranju pokreće **bez ijednog nebeskog tela** i bez sata/daljinometra. Dodavanje: `Space` → izabrati objekat → klik u TOP (XY) prikazu.
- Lista SCENE OBJECTS za svaki objekat i instrument ima vidljivu **ikonu kante**. Jedan klik briše samo taj element; ako je bio selektovan, levi panel se zatvara. Drugim klikom na naziv se samo selektuje.
- U 2D prikazima TOP, FRONT, LEFT uklonjen je **duplicirani tekst unutar canvasa** koji se preklapao sa zaglavljem. Zaglavlja su sada jedinstvena i kontrastna, sa oznakama ravni `XY · Z=0`, `XZ · Y=0`, `YZ · X=0`.
- Oznaka skale je pomerena u gornji desni deo svakog 2D panela kako se više ne bi preklapala sa donjim statusom i tekstom alata.
- Testovi: `node --test tests/*.test.js`, `python tools/test_scene_browser.py` i `python tools/test_controls_browser.py`. Browser smoke test koristi zamenski WebGL kontekst; fizički GPU render treba dodatno proveriti na svom računaru.

## Izmene 0.3.0 — 2D Snap, brze sekcije i kontrola skale

- Donja traka omogućava direktno uređivanje `UNIT SCALE`; promena odmah ažurira fizikalno-neutrališnu razmeru prikaza i ujednačava sve kopije kontrole. Negativni i nebrojčani unosi se odbacuju.
- Sedam sekcija desnog panela dostupno je preko tastera 1–7 kao odvojeni plutajući prozori. Oni imaju zajedničko stanje sa glavnim panelom i ostaju dostupni kada je desni panel skupljen; omogućeno je pojedinačno zatvaranje, pomeranje mišem i upravljanje objektima.
- Prečice se ne aktiviraju tokom kucanja u `input`, `select`, `textarea` ili u dijalogu za brisanje scene.
- 2D Snap hvata najbliži izračunati čvor (presecište mrežnih linija) uz vizuelni marker. Pomeranje preko gizmo osa se kvantizuje istim korakom. U 3D režimu Snap se ne može uključiti i ne utiče na manipulisanje telima.
- Odvojene komande `Ravanska` i `Full 3D` nalaze se neposredno u 3D viewportu i sinhronizovane su sa desnim panelom.
- Provere: `npm test`, `python tools/test_controls_browser.py`, `python tools/test_scene_browser.py`, `python tools/test_shortcuts_browser.py`. Automatizovani browser testovi koriste lažni WebGL kontekst jer realni WebGL2 nije podržan u ovom testnom okruženju, tako da stvarni prikaz mora da se proveri u browseru sa uključenim WebGL2.

## Izmene 0.3.1 — veliki gizmo konstantne veličine

- **3D gizmo** crta se u canvas overlay sloju uvek dužine **96 CSS piksela po osi**, nezavisno od udaljenosti kamere, skrol zuma, fokusa i World Scale. Strelice su deblje, sa vidljivim vrhovima i oznakama X/Y/Z.
- **2D gizmo** koristi dužinu **84 CSS piksela po osi** u sva tri ortografska pogleda; zadržava veličinu prilikom zumiranja.
- Hit-test i prevlačenje koriste iste geometrijske krajeve strelica kao prikaz, pa klik na strelicu i njeno prevlačenje i dalje funkcionišu.
- Kada je neka 3D osa gotovo paralelna sa pravcem pogleda, za kontrolnu strelicu koristi se ekranski fallback prikaz da i dalje bude vidljiva; on je UI pomagalo, ne fizička geometrija.
- Dodati testovi: `tests/gizmo.test.js` i `tools/test_gizmo_browser.py`. Postojeći alati, Snap u 2D i fizički proračun nisu menjani.

## Kako ?itati kod

Po?ni od `src/app.js`: tu su stanje scene, HTML doga?aji i petlja osve?avanja. Za ra?unanje otvori `src/physics.js`, a za crtanje `src/render2d.js` i `src/render3d.js`. Zajedni?ke vektorske operacije i projekcije su u `src/math.js`.

`src/ephemeris.js` je izdvojen astronomski primer sa fiksnim datumom; nije aktivna simulacija orbita. Testovi u `tests/` proveravaju prora?une i interakcije. Python alati u `tools/` slu?e izgradnji samostalne stranice i dodatnim browser proverama; stari migracioni alat nije deo svakodnevnog rada.

Komentari obja?njavaju razlog postupka, jedinice i ograni?enja modela. Kilometri objekata, jedinice kamere i CSS pikseli interfejsa nisu me?usobno zamenljivi. Fizi?ki rezultat i vizuelno uve?ana deformacija tako?e su odvojeni.

Menjaj izvorne fajlove, pa obnovi `demo-standalone.html` komandom `python tools/build_standalone.py`. Za proveru pokreni `node --test tests/*.test.js`.
