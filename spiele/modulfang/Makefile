# Braucht SDCC (apt install sdcc) und Python 3. Ergebnis: build/modulfang.gb
B = build

$(B)/modulfang.gb: crt0.s modulfang.c grafik.py kopf.py
	mkdir -p $(B)
	python3 grafik.py $(B)/grafik.h
	sdasgb -o $(B)/crt0.rel crt0.s
	sdcc -msm83 --opt-code-speed -I$(B) -c modulfang.c -o $(B)/modulfang.rel
	sdcc -msm83 --no-std-crt0 --code-loc 0x0200 --data-loc 0xC100 $(B)/crt0.rel $(B)/modulfang.rel -o $(B)/modulfang.ihx
	python3 kopf.py $(B)/modulfang.ihx $@

clean:
	rm -rf $(B)
