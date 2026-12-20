# Host tests for the cartridge logic: make -C firmware/dumper/test
CFLAGS ?= -O2 -Wall -Wextra -Wno-unused-parameter -std=c11
SRC = test_cart.c sim_bus.c ../src/cart.c ../src/crc32.c

test: test_cart
	./test_cart

test_cart: $(SRC) sim_bus.h ../src/cart.h ../src/bus.h
	$(CC) $(CFLAGS) -I. -I../src -o $@ $(SRC)

clean:
	rm -f test_cart

.PHONY: test clean
