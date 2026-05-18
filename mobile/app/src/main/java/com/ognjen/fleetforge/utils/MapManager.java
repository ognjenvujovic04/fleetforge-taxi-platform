package com.ognjen.fleetforge.utils;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.util.Log;

import androidx.core.content.ContextCompat;

import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.MapView;
import org.osmdroid.views.overlay.Marker;
import org.osmdroid.views.overlay.Polyline;

import com.ognjen.fleetforge.R;
import com.ognjen.fleetforge.model.VehicleLocation;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class MapManager {
    private Polyline currentRoute;
    private static final String TAG = "MapManager";
    private final MapView mapView;
    private final Context context;

    private static final double DEFAULT_LAT = 45.2515;
    private static final double DEFAULT_LNG = 19.8369;
    private static final double DEFAULT_ZOOM = 13.0;

    // Store markers so we can clear them later
    private List<Marker> vehicleMarkers = new ArrayList<>();
    private final Map<Long, Marker> vehicleMarkersById = new HashMap<>();

    private static final int YELLOW_TAXI_ICON = R.drawable.yellow_taxi_icon;
    private static final int WHITE_TAXI_ICON = R.drawable.white_taxi_icon;

    public MapManager(MapView mapView, Context context) {
        this.mapView = mapView;
        this.context = context;

        mapView.setMultiTouchControls(true);
    }
    public void centerOnDefault() {
        mapView.getController().setZoom(DEFAULT_ZOOM);
        mapView.getController().setCenter(new GeoPoint(DEFAULT_LAT, DEFAULT_LNG));
    }

    public void displayVehicles(List<VehicleLocation> vehicles) {
        clearVehicleMarkers();
        if (vehicles == null || vehicles.isEmpty()) {
            Log.d(TAG, "No vehicles to display");
            return;
        }

        for (VehicleLocation vehicle : vehicles) {
            updateVehicleLocation(vehicle);
        }
    }

    public void updateVehicleLocation(VehicleLocation vehicle) {
        if (vehicle == null || vehicle.getVehicleId() == null || vehicle.getCurrentLocation() == null) {
            return;
        }

        GeoPoint point = new GeoPoint(
                vehicle.getCurrentLocation().getLatitude(),
                vehicle.getCurrentLocation().getLongitude()
        );

        int iconResId = Boolean.TRUE.equals(vehicle.getIsAvailable())
                ? YELLOW_TAXI_ICON
                : WHITE_TAXI_ICON;

        Marker marker = vehicleMarkersById.get(vehicle.getVehicleId());
        if (marker == null) {
            marker = new Marker(mapView);
            marker.setTitle(vehicle.getModel());
            marker.setSnippet("Type: " + vehicle.getVehicleType());
            applyTaxiIcon(marker, iconResId);
            mapView.getOverlays().add(marker);
            vehicleMarkers.add(marker);
            vehicleMarkersById.put(vehicle.getVehicleId(), marker);
        } else {
            applyTaxiIcon(marker, iconResId);
        }

        marker.setPosition(point);
        applyAzimuth(marker, vehicle.getCurrentLocation().getAzimuth());
        mapView.invalidate();
    }

    /**
     * Creates or updates the white taxi marker for an active ride driver (faces north at 0°).
     */
    public Marker updateActiveRideDriverMarker(
            Marker existing,
            com.ognjen.fleetforge.model.GeoPoint location
    ) {
        if (location == null) {
            return existing;
        }

        GeoPoint position = new GeoPoint(location.getLatitude(), location.getLongitude());
        Marker marker = existing;
        if (marker == null) {
            marker = new Marker(mapView);
            marker.setTitle("Driver Location");
            applyTaxiIcon(marker, WHITE_TAXI_ICON);
            mapView.getOverlays().add(marker);
        }

        marker.setPosition(position);
        applyAzimuth(marker, location.getAzimuth());
        mapView.invalidate();
        return marker;
    }

    private void applyTaxiIcon(Marker marker, int iconResId) {
        Drawable icon = ContextCompat.getDrawable(context, iconResId);
        marker.setIcon(icon);
        marker.setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_CENTER);
    }

    private void applyAzimuth(Marker marker, Double azimuth) {
        if (azimuth != null) {
            marker.setRotation(azimuth.floatValue());
        }
    }

    public void clearVehicleMarkers() {
        for (Marker marker : vehicleMarkers) {
            mapView.getOverlays().remove(marker);
        }
        vehicleMarkers.clear();
        vehicleMarkersById.clear();
        mapView.invalidate();
    }

    public void drawRoute(List<GeoPoint> routePoints, int color) {
        clearRoute();
        if (routePoints == null || routePoints.isEmpty()) {
            return;
        }

        currentRoute = new Polyline();
        currentRoute.setPoints(routePoints);
        currentRoute.setColor(color);
        currentRoute.setWidth(10f);

        mapView.getOverlays().add(currentRoute);
        mapView.invalidate();

        Log.d(TAG, "Drew route with " + routePoints.size() + " points");
    }

    public void clearAll() {
        mapView.getOverlays().clear();
        vehicleMarkers.clear();
        vehicleMarkersById.clear();
        mapView.invalidate();
    }

    public Marker addMarker(double latitude, double longitude, String title, int iconResId) {
        GeoPoint point = new GeoPoint(latitude, longitude);

        Marker marker = new Marker(mapView);
        marker.setPosition(point);
        marker.setTitle(title);

        if (iconResId != 0) {
            marker.setIcon(context.getResources().getDrawable(iconResId));
        }

        mapView.getOverlays().add(marker);
        mapView.invalidate();

        return marker;
    }

    public void removeMarker(Marker marker) {
        mapView.getOverlays().remove(marker);
        mapView.invalidate();
    }
    public void clearRoute() {
        if (currentRoute != null) {
            mapView.getOverlays().remove(currentRoute);
            currentRoute = null;
            mapView.invalidate();
        }
    }
}