package logistics.deliveries.application;

import java.util.List;

public record DeliveryPage(List<DriverDelivery> items, int page, int size, long totalItems) {}
