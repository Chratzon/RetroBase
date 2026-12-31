; Start des Spiels: Stapel, Speicher löschen, DMA-Routine nach HRAM kopieren, dann main()
	.module crt0
	.globl _main
	.globl l__INITIALIZER, s__INITIALIZER, s__INITIALIZED

	.area _HEADER (ABS)
	.org 0x40
	push af
	ld a, #1
	ldh (0x90), a		; Merker: ein Bild ist fertig
	pop af
	reti
	.org 0x100
	nop
	jp start
	.org 0x150
start:
	di
	ld sp, #0xE000
	xor a, a
	ld hl, #0xC000
	ld bc, #0x1E00
clear:
	xor a, a
	ld (hl+), a
	dec bc
	ld a, b
	or a, c
	jr NZ, clear
	ldh (0x90), a
	ld hl, #dma
	ld bc, #0x0A81
copy:
	ld a, (hl+)
	ldh (c), a
	inc c
	dec b
	jr NZ, copy
	call _main
stop:
	jr stop
dma:				; kopiert C000-C09F in den Sprite-Speicher
	ld a, #0xC0
	ldh (0x46), a
	ld a, #40
wait:
	dec a
	jr NZ, wait
	ret

	.area _CODE
_waitFrame::
	halt
	nop
	ldh a, (0x90)
	or a, a
	jr Z, _waitFrame
	xor a, a
	ldh (0x90), a
	jp 0xFF81

	.area _CODE
	.area _INITIALIZER
	.area _DATA
	.area _INITIALIZED
	.area _BSS
